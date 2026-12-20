-- One transaction per explicit, confirmed CSV import. No application role is elevated.
create table public.kolium_csv_import_receipts (
  user_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  import_key uuid not null,
  task_count integer not null check (task_count between 1 and 500),
  primary key (user_id, import_key)
);
alter table public.kolium_csv_import_receipts enable row level security;
revoke all on public.kolium_csv_import_receipts from public, anon;
grant select, insert on public.kolium_csv_import_receipts to authenticated;
create policy owner_csv_receipt_read on public.kolium_csv_import_receipts for select to authenticated
  using (user_id=(select auth.uid()));
create policy owner_csv_receipt_add on public.kolium_csv_import_receipts for insert to authenticated
  with check (user_id=(select auth.uid()));

create function public.kolium_import_owned_tasks_csv(p_owner text, p_import_key uuid, p_tasks jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  v_owner text := auth.uid();
  v_task jsonb;
  v_time jsonb;
  v_map jsonb := '{}'::jsonb;
  v_id bigint;
  v_src text;
  v_parent_src text;
  v_parent bigint;
  v_time_count int := 0;
  v_count int;
  v_existing int;
  v_start timestamptz;
  v_end timestamptz;
begin
  if v_owner is null or v_owner is distinct from p_owner or p_import_key is null then
    raise exception 'No authenticated CSV import session' using errcode='42501';
  end if;
  if jsonb_typeof(p_tasks) is distinct from 'array' or octet_length(p_tasks::text)>1048576 then
    raise exception 'Invalid CSV contents' using errcode='22023';
  end if;
  v_count := jsonb_array_length(p_tasks);
  if v_count < 1 or v_count > 500 then raise exception 'Invalid CSV task count' using errcode='22023'; end if;

  insert into public.kolium_csv_import_receipts(user_id,import_key,task_count) values(v_owner,p_import_key,v_count)
    on conflict do nothing;
  if not found then
    select task_count into strict v_existing from public.kolium_csv_import_receipts
      where user_id=v_owner and import_key=p_import_key;
    return v_existing;
  end if;

  for v_task in select value from jsonb_array_elements(p_tasks) loop
    v_src := v_task->>'sourceId';
    v_parent_src := v_task->>'sourceParent';
    if jsonb_typeof(v_task) is distinct from 'object' or v_src is null or v_src !~ '^[a-zA-Z0-9_-]{1,80}$'
       or v_map ? v_src or (v_parent_src is not null and not (v_map ? v_parent_src))
       or coalesce(length(btrim(v_task->>'title')),0) not between 1 and 160
       or coalesce(length(v_task->>'description'),0)>20000
       or coalesce(length(v_task->>'responsible'),0)>160
       or coalesce(v_task->>'status','') not in ('Open','In Progress','Review','Done')
       or coalesce(v_task->>'totalTimeSpent','') !~ '^[0-9]{1,15}$'
       or coalesce(v_task->>'createdAt','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
       or jsonb_typeof(v_task->'timeEntries') is distinct from 'array' then
      raise exception 'Invalid CSV row or task relation' using errcode='22023';
    end if;
    v_time_count := v_time_count + jsonb_array_length(v_task->'timeEntries');
    if v_time_count>3000 then raise exception 'Too many CSV times' using errcode='22023'; end if;
    v_parent := (v_map->>v_parent_src)::bigint;
    insert into public.tasks(user_id,parent_id,title,description,status,created_at,due_date,estimation,responsible,total_time_ms)
    values(v_owner,v_parent,btrim(v_task->>'title'),coalesce(v_task->>'description',''),v_task->>'status',
           (v_task->>'createdAt')::timestamptz,(v_task->>'dueDate')::date,
           (v_task->>'estimation')::integer,v_task->>'responsible',(v_task->>'totalTimeSpent')::bigint)
    returning id into strict v_id;
    v_map := jsonb_set(v_map,array[v_src],to_jsonb(v_id));
    for v_time in select value from jsonb_array_elements(v_task->'timeEntries') loop
      if coalesce(v_time->>'start','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$'
         or coalesce(v_time->>'end','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' then
        raise exception 'CSV times must be closed and UTC' using errcode='22023';
      end if;
      v_start := (v_time->>'start')::timestamptz;
      v_end := (v_time->>'end')::timestamptz;
      insert into public.time_entries(user_id,task_id,start_time,end_time) values(v_owner,v_id,v_start,v_end);
    end loop;
  end loop;
  return v_count;
end;
$$;
revoke all on function public.kolium_import_owned_tasks_csv(text,uuid,jsonb) from public,anon;
grant execute on function public.kolium_import_owned_tasks_csv(text,uuid,jsonb) to authenticated;
