-- Initial Amplify Gen 3 preview migration. Never apply this file to Supabase.
create table public."feature_requests" (
  "id" uuid not null default gen_random_uuid(),
  "user_id" text,
  "description" text not null,
  "type" text not null,
  "priority" text not null,
  "created_at" timestamp with time zone default now()
);

create table public."personal_access_tokens" (
  "id" uuid not null default gen_random_uuid(),
  "user_id" text not null,
  "name" text not null,
  "token_prefix" text not null,
  "token_hash" text not null,
  "created_at" timestamp with time zone not null default now(),
  "last_used_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "revoked_at" timestamp with time zone
);

create table public."profiles" (
  "id" text not null,
  "username" text not null,
  "display_name" text,
  "avatar_url" text,
  "created_at" timestamp with time zone not null default now(),
  "updated_at" timestamp with time zone not null default now(),
  "credits" integer not null default 5,
  "about" text,
  "linkedin" text,
  "plan" text default 'Starter'::text,
  "plan_status" text default 'active'::text
);

create table public."task_comments" (
  "id" uuid not null default gen_random_uuid(),
  "task_id" bigint not null,
  "user_id" text not null,
  "author_name" text not null,
  "author_avatar" text,
  "content" text not null,
  "created_at" timestamp with time zone not null default now()
);

create table public."tasks" (
  "id" bigint generated always as identity not null,
  "created_at" timestamp with time zone not null default now(),
  "title" text not null,
  "description" text,
  "status" text not null default 'Open'::text,
  "due_date" date,
  "parent_id" bigint,
  "user_id" text not null,
  "total_time_ms" bigint not null default 0,
  "estimation" integer,
  "responsible" text
);

create table public."time_entries" (
  "id" bigint generated always as identity not null,
  "created_at" timestamp with time zone not null default now(),
  "start_time" timestamp with time zone not null,
  "end_time" timestamp with time zone,
  "task_id" bigint not null,
  "user_id" text not null
);

alter table public."feature_requests" add CHECK ((priority = ANY (ARRAY['Low'::text, 'Medium'::text, 'High'::text])));

alter table public."feature_requests" add CHECK ((type = ANY (ARRAY['bug'::text, 'help'::text, 'feature'::text])));

alter table public."feature_requests" add PRIMARY KEY (id);

alter table public."personal_access_tokens" add CHECK (((char_length(name) >= 1) AND (char_length(name) <= 100)));

alter table public."personal_access_tokens" add PRIMARY KEY (id);

alter table public."personal_access_tokens" add UNIQUE (token_hash);

alter table public."profiles" add CHECK (((char_length(username) >= 3) AND (char_length(username) <= 50)));

alter table public."profiles" add CHECK ((plan = ANY (ARRAY['Starter'::text, 'Professional'::text, 'Enterprise'::text])));

alter table public."profiles" add PRIMARY KEY (id);

alter table public."profiles" add UNIQUE (username);

alter table public."task_comments" add PRIMARY KEY (id);

alter table public."tasks" add CHECK ((estimation = ANY (ARRAY[1, 2, 3, 5, 8, 13])));

alter table public."tasks" add CHECK ((status = ANY (ARRAY['Open'::text, 'In Progress'::text, 'Review'::text, 'Done'::text])));

alter table public."tasks" add CHECK ((total_time_ms >= 0));

alter table public."tasks" add PRIMARY KEY (id);

alter table public."time_entries" add CHECK (((end_time IS NULL) OR (end_time >= start_time)));

alter table public."time_entries" add PRIMARY KEY (id);

alter table public."feature_requests" add FOREIGN KEY (user_id) REFERENCES auth."user"(id);

alter table public."personal_access_tokens" add FOREIGN KEY (user_id) REFERENCES auth."user"(id) ON DELETE CASCADE;

alter table public."profiles" add FOREIGN KEY (id) REFERENCES auth."user"(id) ON DELETE CASCADE;

alter table public."task_comments" add FOREIGN KEY (user_id) REFERENCES auth."user"(id);

alter table public."tasks" add FOREIGN KEY (user_id) REFERENCES auth."user"(id) ON DELETE CASCADE;

alter table public."time_entries" add FOREIGN KEY (user_id) REFERENCES auth."user"(id) ON DELETE CASCADE;

CREATE INDEX idx_personal_access_tokens_active_hash ON public.personal_access_tokens USING btree (token_hash) WHERE (revoked_at IS NULL);

CREATE INDEX idx_personal_access_tokens_user_id ON public.personal_access_tokens USING btree (user_id);

CREATE INDEX idx_tasks_parent_id ON public.tasks USING btree (parent_id);

CREATE INDEX idx_tasks_user_id ON public.tasks USING btree (user_id);

CREATE INDEX idx_time_entries_start_time ON public.time_entries USING btree (start_time);

CREATE INDEX idx_time_entries_task_id ON public.time_entries USING btree (task_id);

CREATE INDEX idx_time_entries_user_id ON public.time_entries USING btree (user_id);

-- Prevent relationships between records owned by different users.
alter table public.tasks add unique (id, user_id);
alter table public.tasks add foreign key (parent_id, user_id) references public.tasks(id, user_id) on delete cascade;
alter table public.task_comments add foreign key (task_id, user_id) references public.tasks(id, user_id) on delete cascade;
alter table public.time_entries add foreign key (task_id, user_id) references public.tasks(id, user_id) on delete cascade;

create index idx_task_comments_user_id on public.task_comments(user_id);
create index idx_task_comments_task_id on public.task_comments(task_id);
create index idx_feature_requests_user_id on public.feature_requests(user_id);

create function public.kolium_touch_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
revoke execute on function public.kolium_touch_profile() from public;
create trigger profiles_updated_at before update on public.profiles for each row
execute function public.kolium_touch_profile();

grant select, insert, delete on public.tasks, public.time_entries to authenticated;
grant update (title, description, status, due_date, parent_id, total_time_ms, estimation, responsible) on public.tasks to authenticated;
grant update (start_time, end_time) on public.time_entries to authenticated;
grant select, insert, delete on public.task_comments to authenticated;
grant select, insert on public.feature_requests to authenticated;
grant select on public.profiles to authenticated;
grant insert (id, username, display_name, avatar_url, about, linkedin) on public.profiles to authenticated;
grant update (username, display_name, avatar_url, about, linkedin) on public.profiles to authenticated;

-- Do not expose token hashes or token management to browsers.
revoke all on public.personal_access_tokens from public, anon, authenticated;

alter table public.tasks enable row level security;
create policy owner_select on public.tasks for select to authenticated using (user_id = (select auth.uid()));
create policy owner_insert on public.tasks for insert to authenticated with check (user_id = (select auth.uid()));
create policy owner_update on public.tasks for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_delete on public.tasks for delete to authenticated using (user_id = (select auth.uid()));
alter table public.time_entries enable row level security;
create policy owner_select on public.time_entries for select to authenticated using (user_id = (select auth.uid()));
create policy owner_insert on public.time_entries for insert to authenticated with check (user_id = (select auth.uid()));
create policy owner_update on public.time_entries for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy owner_delete on public.time_entries for delete to authenticated using (user_id = (select auth.uid()));
alter table public.task_comments enable row level security;
create policy owner_select on public.task_comments for select to authenticated using (user_id = (select auth.uid()));
create policy owner_insert on public.task_comments for insert to authenticated with check (user_id = (select auth.uid()));
create policy owner_delete on public.task_comments for delete to authenticated using (user_id = (select auth.uid()));
alter table public.feature_requests enable row level security;
create policy owner_select on public.feature_requests for select to authenticated using (user_id = (select auth.uid()));
create policy owner_insert on public.feature_requests for insert to authenticated with check (user_id = (select auth.uid()));
alter table public.profiles enable row level security;
create policy owner_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy owner_insert on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy owner_update on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
alter table public.personal_access_tokens enable row level security;
