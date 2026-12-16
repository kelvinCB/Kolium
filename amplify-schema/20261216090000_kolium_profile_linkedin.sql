-- Additive and nullable; do not rewrite older profile data or alter RLS.
alter table public.profiles add column if not exists linkedin text;
grant insert (linkedin), update (linkedin) on public.profiles to authenticated;

create or replace function public.kolium_validate_profile_linkedin() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.linkedin is not distinct from old.linkedin then return new; end if;
  end if;
  if new.linkedin is not null and new.linkedin !~ '^https://www[.]linkedin[.]com/in/[A-Za-z0-9][A-Za-z0-9._-]{0,199}$' then
    raise exception using errcode = '23514', message = 'Enter a valid LinkedIn profile URL';
  end if;
  return new;
end;
$$;
revoke execute on function public.kolium_validate_profile_linkedin() from public;
drop trigger if exists profiles_validate_linkedin on public.profiles;
create trigger profiles_validate_linkedin before insert or update of linkedin on public.profiles
for each row execute function public.kolium_validate_profile_linkedin();
