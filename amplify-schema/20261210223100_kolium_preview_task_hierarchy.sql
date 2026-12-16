-- Confine these rules to the isolated Amplify schema until a reviewed cutover.
create function public.kolium_guard_task_hierarchy() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare
    closed_at timestamptz;
    elapsed_ms bigint;
begin
    -- Serializes changes in one owner's tree, including disjoint moves touching the same lineage.
    perform pg_advisory_xact_lock(hashtextextended(new.user_id, 76592011));

    if new.parent_id is not null then
        if new.parent_id = new.id or exists (
            with recursive ancestry(id,parent_id) as (
                select id,parent_id from public.tasks where id=new.parent_id and user_id=new.user_id
                union
                select t.id,t.parent_id from public.tasks t join ancestry a on t.id=a.parent_id
                where t.user_id=new.user_id
            )
            select 1 from ancestry where id=new.id
        ) then
            raise exception 'Task cycle is not permitted' using errcode='23514';
        end if;
    end if;
    if tg_op = 'UPDATE' and new.status = 'Done' and old.status <> 'Done' then
        if exists (
            with recursive descendants(id,status) as (
                select id,status from public.tasks where parent_id=new.id and user_id=new.user_id
                union
                select t.id,t.status from public.tasks t join descendants d on d.id=t.parent_id
                where t.user_id=new.user_id
            )
            select 1 from descendants where status <> 'Done'
        ) then
            raise exception 'Finish open subtasks before completing their parent' using errcode='23514';
        end if;
        closed_at := clock_timestamp();
        update public.time_entries set end_time=greatest(start_time,least(closed_at,start_time+interval '8 hours'))
        where task_id=new.id and user_id=new.user_id and end_time is null;
        select coalesce(sum(floor(extract(epoch from least(end_time-start_time,interval '8 hours'))*1000)),0)::bigint
        into elapsed_ms from public.time_entries where task_id=new.id and user_id=new.user_id and end_time is not null;
        new.total_time_ms := greatest(old.total_time_ms,new.total_time_ms,elapsed_ms);
    end if;
    return new;
end;
$$;
revoke execute on function public.kolium_guard_task_hierarchy() from public, anon;
create trigger kolium_task_tree_before_write before insert or update of parent_id,status
on public.tasks for each row execute function public.kolium_guard_task_hierarchy();
