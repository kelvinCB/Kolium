-- Additive migration for the isolated Amplify backend. Do not run against Supabase.
create unique index kolium_one_open_timer_per_task
    on public.time_entries(task_id, user_id) where end_time is null;

create function public.kolium_task_timer(p_task bigint, p_action text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    owner_id text := auth.uid();
    task_status text;
    previous_total bigint;
    started_at timestamptz;
    captured_at timestamptz;
    tracked_total bigint;
begin
    if owner_id is null or p_action is null or p_action not in ('read', 'start', 'pause') then
        raise exception 'Invalid timer request' using errcode = '22023';
    end if;
    if p_action = 'read' then
        select status, total_time_ms into task_status, previous_total
        from public.tasks where id = p_task and user_id = owner_id;
    else
        -- Serialize changes for this task even if two tabs click together.
        select status, total_time_ms into task_status, previous_total
        from public.tasks where id = p_task and user_id = owner_id for update;
    end if;
    if not found then raise exception 'Task not found' using errcode = 'P0002'; end if;
    captured_at := clock_timestamp();
    if p_action = 'start' then
        if task_status = 'Done' then
            raise exception 'Completed task cannot start a timer' using errcode = '22023';
        end if;
        if not exists (select 1 from public.time_entries where task_id = p_task
                       and user_id = owner_id and end_time is null) then
            insert into public.time_entries(task_id,user_id,start_time)
            values (p_task,owner_id,captured_at);
        end if;
        update public.tasks set status = 'In Progress'
        where id = p_task and user_id = owner_id and status <> 'In Progress';
        task_status := 'In Progress';
    elsif p_action = 'pause' then
        update public.time_entries
        set end_time = greatest(start_time, least(captured_at, start_time + interval '8 hours'))
        where task_id = p_task and user_id = owner_id and end_time is null;
    end if;
    select max(start_time) filter (where end_time is null),
           coalesce(sum(floor(extract(epoch from least(end_time - start_time, interval '8 hours')) * 1000))
                    filter (where end_time is not null), 0)::bigint
    into started_at, tracked_total
    from public.time_entries where task_id = p_task and user_id = owner_id;
    return jsonb_build_object('startedAt', started_at, 'serverNow', captured_at,
                              'totalMs', greatest(previous_total, tracked_total), 'status', task_status);
end;
$$;
revoke execute on function public.kolium_task_timer(bigint,text) from public, anon;
grant execute on function public.kolium_task_timer(bigint,text) to authenticated;
