-- Student loans: a Lunch Flow account can be matched to a loan, to compare its balance with the loan ledger.
-- Nothing from the feed is written to the ledger. Safe to run more than once.

alter table public.card_feeds
  add column if not exists loan_id     uuid references public.loans (id) on delete set null,
  add column if not exists balance     numeric(18,4),     -- as Lunch Flow reports it: negative while money is owed
  add column if not exists balance_at  timestamptz,       -- when that balance was read
  add column if not exists feed_latest date;              -- newest transaction the feed holds (loan accounts)

create unique index if not exists card_feeds_loan_uq on public.card_feeds (loan_id) where loan_id is not null;

alter table public.card_feeds drop constraint if exists card_feeds_one_use;
alter table public.card_feeds add constraint card_feeds_one_use check (account_id is null or loan_id is null);

drop policy if exists card_feeds_link on public.card_feeds;
create policy card_feeds_link on public.card_feeds for update to authenticated
  using (public.is_member(household_id))
  with check (
    public.is_member(household_id)
    and (account_id is null or exists (select 1 from public.accounts a where a.id = card_feeds.account_id and a.household_id = card_feeds.household_id))
    and (loan_id is null or exists (select 1 from public.loans l where l.id = card_feeds.loan_id and l.household_id = card_feeds.household_id))
  );
grant update (loan_id) on public.card_feeds to authenticated;
