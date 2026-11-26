-- Pensions, loans, wedding, FX curve, planned asset sales.

-- ------------------------------------------------------------------ pensions
create table public.pension_pots (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  account_id            uuid not null references public.accounts (id) on delete cascade,
  owner                 public.member_name_t not null,
  provider              text,
  your_monthly          numeric(18,4) not null default 0,
  employer_monthly      numeric(18,4) not null default 0,
  employer_pct_of_base  numeric(9,6),              -- e.g. 0.125; when set, employer_monthly is derived from base salary
  years_to_retirement   smallint not null check (years_to_retirement >= 0),
  growth_rate           numeric(9,6),              -- null = use the pension_growth assumption
  contribution_growth   numeric(9,6),              -- null = use the income_growth assumption
  unique (account_id)
);

-- --------------------------------------------------------------------- loans
create table public.loans (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  name            text not null,
  owner           public.member_name_t not null,
  currency        char(3) not null,
  opening_balance numeric(18,4) not null default 0,
  open_date       date not null,
  rate_source     text not null default 'implied' check (rate_source in ('implied', 'manual')),
  account_id      uuid references public.accounts (id) on delete set null,
  unique (household_id, name)
);

create table public.loan_transactions (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  loan_id      uuid not null references public.loans (id) on delete cascade,
  date         date not null,
  description  text not null,
  principal    numeric(18,4) not null default 0,   -- signed: disbursement +, repayment -
  interest     numeric(18,4) not null default 0,
  fees         numeric(18,4) not null default 0,
  total        numeric(18,4) generated always as (principal + interest + fees) stored,
  -- de-duplication on CSV import (date + loan + description + amounts)
  unique (loan_id, date, description, principal, interest, fees)
);
create index on public.loan_transactions (loan_id, date);

-- -------------------------------------------------------------------- wedding
create table public.venues (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  name         text not null,
  location     text,
  quote_date   date,
  guests_day   integer,                            -- guests driving per-head costs (30-69 vs 70+ tier switch)
  discounts    numeric(18,4) not null default 0,   -- stored negative, as in the quote
  venue_hire   numeric(18,4) not null default 0,
  notes        text,
  unique (household_id, name)
);

create table public.venue_quote_items (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  venue_id              uuid not null references public.venues (id) on delete cascade,
  category              text not null,             -- Catering | Drinks | Venue | Accommodation | Extras | Next Day
  item                  text not null,
  price_30_69pp         numeric(18,4),
  price_70plus_or_fixed numeric(18,4),
  is_fixed              boolean not null default false,
  guests                integer,                   -- null = use the venue's guest count
  selected              boolean not null default false,
  notes                 text,
  sort_order            integer not null default 0
);

create table public.venue_discounts (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  venue_id     uuid not null references public.venues (id) on delete cascade,
  description  text not null,
  amount       numeric(18,4) not null check (amount <= 0),
  condition    text
);

create table public.venue_payment_schedule (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  venue_id     uuid not null references public.venues (id) on delete cascade,
  kind         text not null check (kind in ('retainer', 'halfway', 'final', 'damages_deposit')),
  amount       numeric(18,4) not null,
  due_date     date,
  is_paid      boolean not null default false,
  payee        text,
  refundable   boolean not null default false
);

create table public.wedding (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null unique default public.current_household_id() references public.households (id) on delete cascade,
  wedding_date     date not null default '2027-04-22',
  active_venue_id  uuid references public.venues (id) on delete set null,
  savings_source_category_id uuid references public.categories (id) on delete set null,  -- budget line that funds the wedding
  contingency_pct  numeric(9,6) not null default 0.10
);

create table public.wedding_budget_items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  category     text not null,
  item         text not null,
  budget       numeric(18,4) not null default 0,
  actual       numeric(18,4) not null default 0,
  due          date,
  paid         boolean not null default false,
  deposit      numeric(18,4) not null default 0,
  notes        text,
  sort_order   integer not null default 0
);

create type public.guest_side_t as enum ('Hope', 'Vanessa');
create table public.guests (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  side             public.guest_side_t not null,
  first_name       text not null,
  last_name        text,
  plus_one_name    text,
  plus_one_rsvp    text check (plus_one_rsvp in ('Confirmed', 'Declined', 'Awaiting', 'N/A')),
  group_name       text,
  day_or_evening   text check (day_or_evening in ('Day', 'Day & Evening', 'Evening', 'Children')),
  invite_sent      boolean not null default false,
  rsvp             text check (rsvp in ('Confirmed', 'Declined', 'Awaiting', 'N/A')) default 'Awaiting',
  dietary          text,
  meal             text,
  table_name       text,
  contact          text,
  gift_received    text,
  thank_you_sent   boolean not null default false,
  notes            text
);
create index on public.guests (household_id, side);

-- ----------------------------------------------------------------- other FX
create table public.fx_curve_inputs (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null unique default public.current_household_id() references public.households (id) on delete cascade,
  spot          numeric(18,8) not null default 1.35,       -- GBPUSD
  valuation_date date not null default current_date,
  direction     text not null default 'GBP->USD' check (direction in ('GBP->USD', 'USD->GBP')),
  amount_per_month numeric(18,4) not null default 1000,
  first_month   smallint not null default 1,
  last_month    smallint not null default 60
);

create table public.zero_rates (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  tenor        text not null,
  years        numeric(9,4) not null,
  gbp_rate     numeric(9,6) not null,   -- continuously compounded, annual
  usd_rate     numeric(9,6) not null,
  notes        text,
  unique (household_id, years)
);

create table public.planned_asset_sales (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  asset        text not null,
  account_id   uuid references public.accounts (id) on delete set null,
  proceeds     numeric(18,4) not null default 0,
  sale_month   smallint not null check (sale_month >= 1),   -- month index from model start (1 = Jun 2026)
  allocation   text not null default 'stocks_shares' check (allocation in ('debt_paydown', 'stocks_shares')),
  notes        text
);

create table public.scenarios (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  name         text not null,
  assumptions  jsonb not null,
  results      jsonb,
  created_at   timestamptz not null default now(),
  unique (household_id, name)
);

create trigger audit_loans    after insert or update or delete on public.loans              for each row execute function public.audit_row_change();
create trigger audit_pensions after insert or update or delete on public.pension_pots       for each row execute function public.audit_row_change();
create trigger audit_wbudget  after insert or update or delete on public.wedding_budget_items for each row execute function public.audit_row_change();
create trigger audit_sales    after insert or update or delete on public.planned_asset_sales for each row execute function public.audit_row_change();
