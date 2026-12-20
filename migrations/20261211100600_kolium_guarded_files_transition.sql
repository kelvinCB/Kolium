-- Local proposal only; deliberately outside amplify-migrations.
alter table public.tasks add column trashed_at timestamptz, add column trash_root_id bigint, add column attachment_epoch bigint not null default 0;
alter table public.tasks add check ((trashed_at is null) = (trash_root_id is null));
create index fixture_tasks_trash_owner_root on public.tasks(user_id,trash_root_id) where trashed_at is not null;

-- A direct DELETE would permanently cascade through task, time, and comment rows.
revoke delete on public.tasks from public, anon, authenticated;
alter policy owner_select on public.tasks using (user_id=(select auth.uid()) and trashed_at is null);
alter policy owner_update on public.tasks using (user_id=(select auth.uid()) and trashed_at is null)
  with check (user_id=(select auth.uid()) and trashed_at is null);

create function public.kolium_fixture_task_is_live(p_task bigint) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.tasks where id=p_task and user_id=auth.uid() and trashed_at is null);
$$;
revoke all on function public.kolium_fixture_task_is_live(bigint) from public, anon;
grant execute on function public.kolium_fixture_task_is_live(bigint) to authenticated;

alter policy owner_insert on public.tasks with check (user_id=(select auth.uid()) and trashed_at is null
  and (parent_id is null or public.kolium_fixture_task_is_live(parent_id)));
alter policy owner_update on public.tasks with check (user_id=(select auth.uid()) and trashed_at is null
  and (parent_id is null or public.kolium_fixture_task_is_live(parent_id)));
alter policy owner_select on public.task_comments using (user_id=(select auth.uid()) and public.kolium_fixture_task_is_live(task_id));
alter policy owner_insert on public.task_comments with check (user_id=(select auth.uid()) and public.kolium_fixture_task_is_live(task_id));
alter policy owner_delete on public.task_comments using (user_id=(select auth.uid()) and public.kolium_fixture_task_is_live(task_id));
alter policy owner_select on public.time_entries using (user_id=(select auth.uid()) and public.kolium_fixture_task_is_live(task_id));
alter policy owner_insert on public.time_entries with check (user_id=(select auth.uid()) and public.kolium_fixture_task_is_live(task_id));
alter policy owner_update on public.time_entries using (user_id=(select auth.uid()) and public.kolium_fixture_task_is_live(task_id))
  with check (user_id=(select auth.uid()) and public.kolium_fixture_task_is_live(task_id));
alter policy owner_delete on public.time_entries using (user_id=(select auth.uid()) and public.kolium_fixture_task_is_live(task_id));

create function public.kolium_fixture_task_trash(p_task bigint, p_restore boolean) returns integer
language plpgsql security definer set search_path='' as $$
declare
  v_owner text := auth.uid();
  v_root public.tasks%rowtype;
  v_count integer;
begin
  if v_owner is null then raise exception using errcode='42501', message='Sign in'; end if;
  if p_restore is null then raise exception using errcode='22023', message='Invalid operation'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('kolium-trash:'||v_owner,0));
  select * into v_root from public.tasks where id=p_task and user_id=v_owner for update;
  if not found then raise exception using errcode='P0002', message='Task unavailable'; end if;
  if p_restore then
    if v_root.trash_root_id is distinct from p_task then
      raise exception using errcode='P0002', message='Trash item unavailable';
    end if;
    if v_root.parent_id is not null and not public.kolium_fixture_task_is_live(v_root.parent_id) then
      raise exception using errcode='23514', message='Restore parent first';
    end if;
    update public.tasks set trashed_at=null, trash_root_id=null where user_id=v_owner and trash_root_id=p_task;
  else
    if v_root.trashed_at is not null then raise exception using errcode='P0002', message='Task unavailable'; end if;
    if exists (
      with recursive branch(id) as (
        select p_task
        union
        select child.id from public.tasks child join branch on child.parent_id=branch.id
          where child.user_id=v_owner and child.trashed_at is null
      )
      select 1 from public.time_entries e join branch on branch.id=e.task_id
        where e.user_id=v_owner and e.end_time is null
    ) then raise exception using errcode='23514', message='Pause active timers first'; end if;
    with recursive branch(id) as (
      select p_task
      union
      select child.id from public.tasks child join branch on child.parent_id=branch.id
        where child.user_id=v_owner and child.trashed_at is null
    )
    update public.tasks set trashed_at=pg_catalog.statement_timestamp(),trash_root_id=p_task,attachment_epoch=attachment_epoch+1
       where user_id=v_owner and id in (select id from branch);
  end if;
  get diagnostics v_count=row_count;
  return v_count;
end;
$$;
revoke all on function public.kolium_fixture_task_trash(bigint,boolean) from public, anon;
grant execute on function public.kolium_fixture_task_trash(bigint,boolean) to authenticated;

create table public.kolium_fixture_files (
  owner_id text not null,
  task_id bigint not null,
  file_id text not null,
  epoch bigint not null,
  bytes integer not null check(bytes between 1 and 10485760),
  primary key(owner_id,task_id,file_id),
  foreign key(task_id,owner_id) references public.tasks(id,user_id) on delete cascade
);
revoke all on public.kolium_fixture_files from public, anon, authenticated;
create function public.kolium_fixture_files_list(p_task bigint)
returns table(id text, epoch bigint, bytes integer)
language sql security definer set search_path='' as $$
  select file_id,epoch,bytes from public.kolium_fixture_files
    where task_id=p_task and owner_id=auth.uid() and public.kolium_fixture_task_is_live(p_task);
$$;
create function public.kolium_fixture_file_commit(p_task bigint,p_epoch bigint,p_id text,p_bytes integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare v public.tasks%rowtype;
begin
  select * into v from public.tasks where id=p_task and user_id=auth.uid() for update;
  if not found or v.trashed_at is not null or v.attachment_epoch is distinct from p_epoch then return false; end if;
  if p_id is null or length(p_id)>160 or p_bytes is null or not(p_bytes between 1 and 10485760) then return false; end if;
  insert into public.kolium_fixture_files values(v.user_id,p_task,p_id,p_epoch,p_bytes) on conflict do nothing;
  return exists(select 1 from public.kolium_fixture_files where owner_id=v.user_id and task_id=p_task
       and file_id=p_id and epoch=p_epoch and bytes=p_bytes);
end;
$$;
revoke all on function public.kolium_fixture_files_list(bigint), public.kolium_fixture_file_commit(bigint,bigint,text,integer) from public,anon;
grant execute on function public.kolium_fixture_files_list(bigint), public.kolium_fixture_file_commit(bigint,bigint,text,integer) to authenticated;

-- Transition release never exposes trash mutations. Enable in a separate migration
-- after the old direct links have expired and the mediated downloads have passed.
revoke execute on function public.kolium_fixture_task_trash(bigint,boolean) from authenticated;
