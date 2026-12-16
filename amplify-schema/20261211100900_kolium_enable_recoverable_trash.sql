-- Enable only after guarded downloads are live and old links have drained.
-- Serialize edits that could otherwise add a child or start a timer mid-trash.
create function public.kolium_preserve_live_trash_target() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_task bigint;
begin
  if tg_table_name='tasks' then v_task := new.parent_id; else v_task := new.task_id; end if;
  if new.user_id is null or v_task is null then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kolium-trash:'||new.user_id,0));
  if not exists(select 1 from public.tasks where id=v_task and user_id=new.user_id and trashed_at is null) then
    raise exception using errcode='23514', message='Parent task is not active';
  end if;
  return new;
end;
$$;
revoke all on function public.kolium_preserve_live_trash_target() from public,anon,authenticated;
create trigger kolium_trash_guard_task_parent before insert or update of parent_id on public.tasks
  for each row execute function public.kolium_preserve_live_trash_target();
create trigger kolium_trash_guard_comment before insert or update of task_id on public.task_comments
  for each row execute function public.kolium_preserve_live_trash_target();
create trigger kolium_trash_guard_time before insert or update of task_id,start_time,end_time on public.time_entries
  for each row execute function public.kolium_preserve_live_trash_target();

create function public.kolium_fixture_trash_entries()
returns table(id text, title text)
language sql security definer set search_path='' as $$
  select t.id::text,t.title::text from public.tasks t
    where t.user_id=auth.uid() and t.trashed_at is not null and t.id=t.trash_root_id
    order by t.trashed_at desc limit 100;
$$;
revoke all on function public.kolium_fixture_trash_entries() from public,anon;
grant execute on function public.kolium_fixture_trash_entries(), public.kolium_fixture_task_trash(bigint,boolean) to authenticated;
