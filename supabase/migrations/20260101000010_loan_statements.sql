-- Loan statement uploads: a saved column mapping per loan, an import log, and a ledger key that cannot
-- merge two genuinely identical lines.

alter table public.loans add column statement_mapping jsonb;

-- Two identical lines on one day (same loan, description and amounts) are separate transactions. The old
-- unique key would have stored only one, silently understating the balance. `occurrence` numbers them
-- (1, 2, ...) in file order; overlapping statements number the same lines the same way.
alter table public.loan_transactions add column occurrence smallint not null default 1 check (occurrence >= 1);
-- The old key's generated name is truncated by Postgres, so find it instead of naming it.
do $$
declare c text;
begin
  select conname into c from pg_constraint
  where conrelid = 'public.loan_transactions'::regclass and contype = 'u'
    and conkey @> (select array_agg(attnum) from pg_attribute
                   where attrelid = 'public.loan_transactions'::regclass and attname in ('loan_id', 'date', 'description', 'principal', 'interest', 'fees'));
  if c is not null then execute format('alter table public.loan_transactions drop constraint %I', c); end if;
end $$;
alter table public.loan_transactions
  add constraint loan_transactions_dedupe_key unique (loan_id, date, description, principal, interest, fees, occurrence);

create table public.loan_imports (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null default public.current_household_id() references public.households (id) on delete cascade,
  loan_id           uuid not null references public.loans (id) on delete cascade,
  file_name         text not null,
  file_hash         text not null,                 -- SHA-256 of the file text: flags re-uploading the same file
  row_count         integer not null default 0,
  inserted_count    integer not null default 0,
  skipped_count     integer not null default 0,    -- lines already stored
  period_start      date,
  period_end        date,
  statement_balance numeric(18,4),                 -- balance the statement states, if given (loan currency)
  ledger_balance    numeric(18,4),                 -- ledger balance after this import, for the reconciliation record
  imported_at       timestamptz not null default now()
);
create index on public.loan_imports (household_id, imported_at desc);
create index on public.loan_imports (loan_id, file_hash);

create trigger audit_loan_imports after insert or update or delete on public.loan_imports
  for each row execute function public.audit_row_change();

alter table public.loan_imports enable row level security;
alter table public.loan_imports force row level security;
create policy loan_imports_household on public.loan_imports for all to authenticated
  using (public.is_member(household_id)) with check (public.is_member(household_id));
