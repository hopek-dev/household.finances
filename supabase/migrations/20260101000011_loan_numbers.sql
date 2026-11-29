-- The servicer's loan number (as printed on the loan and its statements), so "Loan 1" and "Loan 2" can be told apart
-- and statements that carry the number can be matched to the right loan.
alter table public.loans
  add column if not exists loan_number text check (loan_number is null or loan_number ~ '^[0-9A-Za-z-]{4,40}$');

create unique index if not exists loans_household_number_uq on public.loans (household_id, loan_number) where loan_number is not null;
