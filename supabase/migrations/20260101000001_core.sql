-- Core: households, members, accounts, balances, FX, assumptions, audit, sync runs.
-- Money is numeric(18,4) with an explicit currency column; rates are numeric(18,8).

create extension if not exists pgcrypto with schema extensions;

create type public.owner_t        as enum ('Hope', 'Vanessa', 'Joint');
create type public.member_name_t  as enum ('Hope', 'Vanessa');
create type public.account_type_t as enum ('cash', 'stocks_shares', 'pension', 'property', 'other_property', 'liability');
create type public.account_source_t as enum ('manual', 'trading212', 'monzo', 'uas_loan');

-- ---------------------------------------------------------------- households
create table public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  base_currency char(3) not null default 'GBP',
  created_at timestamptz not null default now()
);

create table public.household_members (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  display_name public.member_name_t not null,
  created_at   timestamptz not null default now(),
  unique (household_id, display_name)
);

-- RLS helper: true when the signed-in user belongs to the household.
create function public.is_member(hid uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members m
    where m.user_id = (select auth.uid()) and m.household_id = hid
  );
$$;

-- Default household for inserts made by a signed-in user.
create function public.current_household_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select m.household_id from public.household_members m where m.user_id = (select auth.uid()) limit 1;
$$;

revoke all on function public.is_member(uuid), public.current_household_id() from public, anon;
grant execute on function public.is_member(uuid), public.current_household_id() to authenticated;

-- ------------------------------------------------------------------ accounts
create table public.accounts (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  name                text not null,
  owner               public.owner_t not null,
  type                public.account_type_t not null,
  currency            char(3) not null default 'GBP',
  provider            text,
  source              public.account_source_t not null default 'manual',
  external_account_id text,
  is_active           boolean not null default true,
  notes               text,
  -- +1 asset / -1 liability (Setup!F in the workbook)
  sign                smallint generated always as (case when type = 'liability' then -1 else 1 end) stored,
  created_at          timestamptz not null default now(),
  unique (household_id, name)
);
create index on public.accounts (household_id);
create unique index accounts_external_uq on public.accounts (household_id, source, external_account_id)
  where external_account_id is not null;

create table public.fx_rates (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  currency      char(3) not null,
  rate_to_gbp   numeric(18,8) not null check (rate_to_gbp > 0),
  as_of         date not null,
  source        text not null default 'manual',   -- 'ecb' | 'manual' | 'xe' ...
  is_override   boolean not null default false,   -- manual override wins over auto-fetch
  created_at    timestamptz not null default now(),
  unique (household_id, currency, as_of)
);
create index on public.fx_rates (household_id, currency, as_of desc);

create table public.balance_snapshots (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  account_id     uuid not null references public.accounts (id) on delete cascade,
  as_of_date     date not null,
  native_value   numeric(18,4) not null,
  fx_rate_to_gbp numeric(18,8) not null check (fx_rate_to_gbp > 0),
  gbp_value      numeric(18,4) generated always as (round(native_value * fx_rate_to_gbp, 4)) stored,
  source         text not null default 'manual',
  created_at     timestamptz not null default now(),
  unique (account_id, as_of_date)               -- one per account per day
);
create index on public.balance_snapshots (household_id, as_of_date);

-- Typed, versioned key/value assumptions. Latest effective_from <= today wins.
create table public.assumptions (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  key            text not null,
  value_type     text not null check (value_type in ('rate', 'amount', 'integer', 'text')),
  value_numeric  numeric(18,8),
  value_text     text,
  effective_from date not null default current_date,
  notes          text,
  created_at     timestamptz not null default now(),
  unique (household_id, key, effective_from),
  check ((value_type = 'text' and value_text is not null) or (value_type <> 'text' and value_numeric is not null))
);

-- --------------------------------------------------------------------- audit
create table public.audit_log (
  id           bigint generated always as identity primary key,
  household_id uuid,
  user_id      uuid,
  at           timestamptz not null default now(),
  action       text not null,       -- INSERT | UPDATE | DELETE | SYNC
  table_name   text not null,
  row_id       text,
  old_data     jsonb,
  new_data     jsonb
);
create index on public.audit_log (household_id, at desc);

create function public.audit_row_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.audit_log (household_id, user_id, action, table_name, row_id, old_data, new_data)
  values (
    nullif(r ->> 'household_id', '')::uuid,
    (select auth.uid()),
    tg_op,
    tg_table_name,
    r ->> 'id',
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

-- Manual edits to these are audited (service-role syncs write sync_runs instead).
create trigger audit_accounts  after insert or update or delete on public.accounts          for each row execute function public.audit_row_change();
create trigger audit_snapshots after insert or update or delete on public.balance_snapshots for each row execute function public.audit_row_change();
create trigger audit_fx        after insert or update or delete on public.fx_rates          for each row execute function public.audit_row_change();
create trigger audit_assump    after insert or update or delete on public.assumptions       for each row execute function public.audit_row_change();

-- ----------------------------------------------------------------- sync runs
create table public.sync_runs (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  provider      text not null check (provider in ('trading212', 'monzo', 'fx', 'uas_csv', 'workbook_import')),
  connection_id uuid,                                  -- FK added with the connections table (phase 4)
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  status        text not null default 'running' check (status in ('running', 'ok', 'error', 'partial')),
  rows          integer not null default 0,
  error         text
);
create index on public.sync_runs (household_id, started_at desc);
