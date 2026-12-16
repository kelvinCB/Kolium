-- Read-only statistics for the signed-in owner, based on recorded session starts.
create function public.kolium_time_statistics(p_start timestamptz, p_end timestamptz)
returns table (id text, title text, status text, "timeSpent" bigint)
language sql stable security invoker set search_path = ''
as $$
  select t.id::text,t.title,t.status::text,
    sum(floor(extract(epoch from greatest(interval '0',least(interval '8 hours',
      coalesce(e.end_time,statement_timestamp())-e.start_time))) * 1000))::bigint as "timeSpent"
  from public.time_entries e
  join public.tasks t on t.id=e.task_id and t.user_id=e.user_id
  where e.user_id=(select auth.uid()) and e.start_time>=p_start and e.start_time<=p_end
  group by t.id,t.title,t.status
  having sum(greatest(interval '0',least(interval '8 hours',coalesce(e.end_time,statement_timestamp())-e.start_time))) > interval '0'
  order by "timeSpent" desc,t.id;
$$;
revoke execute on function public.kolium_time_statistics(timestamptz,timestamptz) from public, anon;
grant execute on function public.kolium_time_statistics(timestamptz,timestamptz) to authenticated;
