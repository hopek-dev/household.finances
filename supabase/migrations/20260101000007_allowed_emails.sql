-- Who may sign in: an allow-list table instead of a bootstrap script.
--
-- Sign-ups are switched on in Supabase Auth, but a trigger on auth.users refuses any email that is not in
-- public.allowed_emails (so no account, and no email, is ever created for anyone else). When an allowed
-- person first signs in, a second trigger adds them to the household as the listed member.
--
-- Manage the list from the dashboard (Table editor or SQL editor):
--   insert into public.allowed_emails (email, display_name) values ('you@example.com', 'Hope');
-- Deleting a row revokes that person's household access immediately.

create table public.allowed_emails (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  email        text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  display_name public.member_name_t not null,
  created_at   timestamptz not null default now(),
  unique (email),
  unique (household_id, display_name)
);

-- ---------------------------------------------------------------- household
-- The app has one household. Inserting an allowed email without a household_id attaches it to that
-- household, creating and seeding it the first time. With more than one household the id must be explicit.
create function public.allowed_emails_prepare()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  hid uuid;
  n   int;
begin
  new.email := lower(btrim(new.email));
  if new.household_id is null then
    select count(*) into n from public.households;
    if n > 1 then
      raise exception 'More than one household exists: set household_id explicitly';
    elsif n = 1 then
      select id into hid from public.households;
    else
      insert into public.households (name) values ('Hope & Vanessa') returning id into hid;
      perform public.seed_household(hid);
    end if;
    new.household_id := hid;
  end if;
  return new;
end;
$$;

-- NOT NULL is checked after BEFORE triggers run, so an insert without household_id is completed by this trigger.
create trigger allowed_emails_prepare before insert on public.allowed_emails
  for each row execute function public.allowed_emails_prepare();

-- Removing an email removes that person's access to household data (their login remains but sees nothing).
create function public.allowed_emails_revoke()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.household_members m
  using auth.users u
  where m.user_id = u.id and lower(u.email) = old.email and m.household_id = old.household_id;
  return old;
end;
$$;
create trigger allowed_emails_revoke after delete on public.allowed_emails
  for each row execute function public.allowed_emails_revoke();

create trigger audit_allowed_emails after insert or update or delete on public.allowed_emails
  for each row execute function public.audit_row_change();

-- ------------------------------------------------------------ auth.users gate
create function public.enforce_allowed_email()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.email is null or not exists (select 1 from public.allowed_emails a where a.email = lower(btrim(new.email))) then
    raise exception 'email_not_allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create function public.join_household_on_signup()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare a public.allowed_emails;
begin
  select * into a from public.allowed_emails where email = lower(btrim(new.email));
  if found then
    insert into public.household_members (user_id, household_id, display_name)
    values (new.id, a.household_id, a.display_name)
    on conflict (user_id) do update set household_id = excluded.household_id, display_name = excluded.display_name;
  end if;
  return new;
end;
$$;

create trigger a_enforce_allowed_email before insert on auth.users
  for each row execute function public.enforce_allowed_email();
create trigger join_household_on_signup after insert on auth.users
  for each row execute function public.join_household_on_signup();

revoke all on function public.allowed_emails_prepare(), public.allowed_emails_revoke(),
  public.enforce_allowed_email(), public.join_household_on_signup() from public, anon, authenticated;

-- ------------------------------------------------------------------------ RLS
alter table public.allowed_emails enable row level security;
alter table public.allowed_emails force row level security;
create policy allowed_emails_read on public.allowed_emails for select to authenticated using (public.is_member(household_id));
-- Read-only for clients: the list is edited from the dashboard or with the service role.
revoke all on public.allowed_emails from authenticated;
grant select on public.allowed_emails to authenticated;
