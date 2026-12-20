-- MCP pilot capability storage and create-only task authorization for Amplify Gen 3.
-- The kill switch is off until an operator enables this preview backend explicitly.
create schema if not exists kolium_private;
grant usage on schema kolium_private to anon, authenticated;

create table kolium_private.mcp_pilot_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into kolium_private.mcp_pilot_settings(singleton, enabled) values (true, false)
on conflict (singleton) do nothing;
alter table kolium_private.mcp_pilot_settings enable row level security;
grant select (singleton, enabled) on kolium_private.mcp_pilot_settings to anon, authenticated;
create policy mcp_pilot_settings_read on kolium_private.mcp_pilot_settings
  for select to anon, authenticated using (singleton);

alter table public.tasks add column mcp_request_key text;
alter table public.tasks add column mcp_request_title text;
create unique index tasks_mcp_request_key_unique on public.tasks(mcp_request_key)
  where mcp_request_key is not null;

-- Browser users can manage their own token metadata. Hashes are write-only for them.
grant select (id, user_id, name, token_prefix, created_at, last_used_at, expires_at, revoked_at)
  on public.personal_access_tokens to authenticated;
grant insert (user_id, name, token_prefix, token_hash, expires_at)
  on public.personal_access_tokens to authenticated;
grant update (revoked_at) on public.personal_access_tokens to authenticated;
create policy mcp_tokens_owner_select on public.personal_access_tokens
  for select to authenticated using (user_id = (select auth.uid()));
create policy mcp_tokens_owner_insert on public.personal_access_tokens
  for insert to authenticated with check (
    user_id = (select auth.uid())
    and exists (select 1 from kolium_private.mcp_pilot_settings s where s.singleton and s.enabled)
  );
create policy mcp_tokens_owner_revoke on public.personal_access_tokens
  for update to authenticated using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Anonymous MCP requests see only the active token matching the one-way fingerprint
-- passed over the private server-to-backend request. No token hash is returned.
grant select (id, user_id, expires_at, revoked_at, token_hash)
  on public.personal_access_tokens to anon;
create policy mcp_tokens_active_capability on public.personal_access_tokens
  for select to anon using (
    token_hash = (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-kolium-mcp-fingerprint')
    and revoked_at is null
    and expires_at is not null
    and expires_at > statement_timestamp()
    and exists (select 1 from kolium_private.mcp_pilot_settings s where s.singleton and s.enabled)
  );

-- MCP can create one default-open task and read only the ID/title receipt for the
-- exact idempotency key it supplied. It has no permission to list or read board tasks.
grant insert (user_id, title, status, mcp_request_key, mcp_request_title)
  on public.tasks to anon;
grant usage on sequence public.tasks_id_seq to anon;
grant select (id, mcp_request_key, mcp_request_title) on public.tasks to anon;
create policy mcp_create_task_only on public.tasks
  for insert to anon with check (
    status = 'Open'
    and title = mcp_request_title
    and mcp_request_key is not null
    and exists (
      select 1 from public.personal_access_tokens t
      where t.user_id = tasks.user_id and t.revoked_at is null
        and t.expires_at > statement_timestamp()
    )
    and exists (select 1 from kolium_private.mcp_pilot_settings s where s.singleton and s.enabled)
  );
create policy mcp_receipt_by_key_only on public.tasks
  for select to anon using (
    mcp_request_key is not null
    and mcp_request_key = (nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-kolium-mcp-request-key')
    and exists (
      select 1 from public.personal_access_tokens t
      where t.user_id = tasks.user_id and t.revoked_at is null
        and t.expires_at > statement_timestamp()
    )
    and exists (select 1 from kolium_private.mcp_pilot_settings s where s.singleton and s.enabled)
  );
