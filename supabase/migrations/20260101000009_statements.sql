-- Statement uploads: credit cards, Wise and any other account fed by CSV files.
-- A "statement source" ties an account to a saved column mapping; each uploaded file is logged in
-- statement_imports. The transactions themselves go into public.transactions (source 'statement').

create table public.statement_sources (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  account_id   uuid not null references public.accounts (id) on delete cascade,
  name         text not null,
  kind         text not null default 'credit_card' check (kind in ('credit_card', 'wise', 'bank')),
  -- Column mapping saved after the first successful import (see src/lib/statement-csv.ts).
  mapping      jsonb,
  created_at   timestamptz not null default now(),
  unique (household_id, name),
  unique (account_id)
);
create index on public.statement_sources (household_id);

create table public.statement_imports (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  source_id       uuid not null references public.statement_sources (id) on delete cascade,
  file_name       text not null,
  file_hash       text not null,                 -- SHA-256 of the file text: warns on re-uploading the same file
  row_count       integer not null default 0,
  inserted_count  integer not null default 0,
  skipped_count   integer not null default 0,    -- rows already stored
  period_start    date,
  period_end      date,
  closing_balance numeric(18,4),                 -- amount owed (cards) or balance, if the user gave one
  imported_at     timestamptz not null default now()
);
create index on public.statement_imports (household_id, imported_at desc);
create index on public.statement_imports (source_id, file_hash);

create trigger audit_statement_sources after insert or update or delete on public.statement_sources
  for each row execute function public.audit_row_change();
create trigger audit_statement_imports after insert or update or delete on public.statement_imports
  for each row execute function public.audit_row_change();

alter table public.statement_sources enable row level security;
alter table public.statement_sources force row level security;
create policy statement_sources_household on public.statement_sources for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));

alter table public.statement_imports enable row level security;
alter table public.statement_imports force row level security;
create policy statement_imports_household on public.statement_imports for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
