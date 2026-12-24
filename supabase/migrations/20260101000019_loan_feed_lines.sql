-- Loan ledger lines can come from the servicer's feed (through Lunch Flow) as well as from statements.
-- external_id makes a feed line land once however often it is read; estimated marks a payment whose split between
-- interest and principal was worked out by the app. Safe to run more than once.
alter table public.loan_transactions
  add column if not exists external_id text,
  add column if not exists estimated   boolean not null default false;

-- Nulls are distinct, so lines from statements (no external id) are unaffected.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'loan_transactions_external_uq') then
    alter table public.loan_transactions add constraint loan_transactions_external_uq unique (loan_id, external_id);
  end if;
end $$;
