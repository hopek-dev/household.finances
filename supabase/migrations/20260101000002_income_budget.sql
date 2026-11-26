-- Income, UK tax parameters, budget, transactions, rules.

create type public.income_type_t   as enum ('salary', 'bonus', 'other');
create type public.frequency_t     as enum ('monthly', 'quarterly', 'annual', 'one_off');
create type public.category_kind_t as enum ('income', 'expense');
create type public.category_group_t as enum ('required', 'discretionary');

create table public.income_sources (
  id                        uuid primary key default gen_random_uuid(),
  household_id              uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  person                    public.member_name_t not null,
  source                    text not null,
  type                      public.income_type_t not null,
  frequency                 public.frequency_t not null default 'monthly',
  gross_annual              numeric(18,4) not null default 0,
  pay_month                 smallint check (pay_month between 1 and 12),
  salary_sacrifice_monthly  numeric(18,4) not null default 0,
  bonus_sacrifice_annual    numeric(18,4) not null default 0,
  notes                     text,
  unique (household_id, person, source, type)
);

-- Parameters per UK tax year. Rates are columns because the workbook hard-codes them.
create table public.tax_years (
  id                   uuid primary key default gen_random_uuid(),
  household_id         uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  start_year           smallint not null,           -- 2025 = 6 Apr 2025 to 5 Apr 2026
  personal_allowance   numeric(18,4) not null,
  pa_taper_threshold   numeric(18,4) not null,
  basic_limit          numeric(18,4) not null,      -- width of the basic-rate band
  higher_limit         numeric(18,4) not null,      -- taxable income at which additional rate starts
  basic_rate           numeric(9,6) not null,
  higher_rate          numeric(9,6) not null,
  additional_rate      numeric(9,6) not null,
  ni_primary_threshold numeric(18,4) not null,
  ni_upper_earnings    numeric(18,4) not null,
  ni_main_rate         numeric(9,6) not null,
  ni_upper_rate        numeric(9,6) not null,
  unique (household_id, start_year)
);

create table public.categories (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  name            text not null,
  kind            public.category_kind_t not null,
  "group"         public.category_group_t,           -- expenses only
  dashboard_group text,                              -- Housing, Utilities... (Dashboard rows 81-105)
  sort_order      integer not null default 0,
  is_active       boolean not null default true,
  unique (household_id, name)
);

-- Budget year = May to April; budget_year is the calendar year it starts in (2026 = May 2026 to Apr 2027).
create table public.budget_plans (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  budget_year  smallint not null,
  category_id  uuid not null references public.categories (id) on delete cascade,
  plan_annual  numeric(18,4) not null default 0,
  unique (household_id, budget_year, category_id)
);

create table public.monthly_actual_overrides (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  month        date not null check (extract(day from month) = 1),
  category_id  uuid not null references public.categories (id) on delete cascade,
  amount       numeric(18,4) not null,
  notes        text,
  unique (household_id, month, category_id)
);

create table public.planned_investments (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  month        date not null check (extract(day from month) = 1),
  amount       numeric(18,4) not null default 0,
  unique (household_id, month)
);

create table public.transactions (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  account_id     uuid not null references public.accounts (id) on delete cascade,
  source         text not null default 'monzo',
  external_id    text not null,
  date           date not null,
  amount         numeric(18,4) not null,           -- negative = money out
  currency       char(3) not null default 'GBP',
  description    text,
  merchant       text,
  monzo_category text,
  category_id    uuid references public.categories (id) on delete set null,
  is_transfer    boolean not null default false,
  notes          text,
  created_at     timestamptz not null default now(),
  unique (household_id, source, external_id)
);
create index on public.transactions (household_id, date desc);
create index on public.transactions (account_id, date desc);

create table public.category_rules (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  match_field    text not null check (match_field in ('merchant', 'description', 'monzo_category')),
  match_type     text not null default 'contains' check (match_type in ('equals', 'contains', 'starts_with')),
  match_value    text not null,
  category_id    uuid not null references public.categories (id) on delete cascade,
  priority       integer not null default 100,
  is_suggestion  boolean not null default false,   -- created by a manual recategorisation, awaiting approval
  created_at     timestamptz not null default now()
);

create trigger audit_income  after insert or update or delete on public.income_sources            for each row execute function public.audit_row_change();
create trigger audit_taxyr   after insert or update or delete on public.tax_years                 for each row execute function public.audit_row_change();
create trigger audit_plans   after insert or update or delete on public.budget_plans              for each row execute function public.audit_row_change();
create trigger audit_overr   after insert or update or delete on public.monthly_actual_overrides  for each row execute function public.audit_row_change();
create trigger audit_pinv    after insert or update or delete on public.planned_investments       for each row execute function public.audit_row_change();
create trigger audit_rules   after insert or update or delete on public.category_rules            for each row execute function public.audit_row_change();
-- Manual recategorisation / transfer flagging on transactions is audited; bulk inserts from sync are not.
create trigger audit_txn_upd after update of category_id, is_transfer, notes on public.transactions for each row execute function public.audit_row_change();
