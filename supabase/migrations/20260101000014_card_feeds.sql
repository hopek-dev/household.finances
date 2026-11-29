-- Credit cards synced through Lunch Flow. The API key is an Edge Function secret; nothing secret is stored here.
-- Safe to run more than once.

alter type public.account_source_t add value if not exists 'lunchflow';

alter table public.connections drop constraint if exists connections_provider_check;
alter table public.connections add constraint connections_provider_check check (provider in ('trading212', 'monzo', 'lunchflow'));

alter table public.sync_runs drop constraint if exists sync_runs_provider_check;
alter table public.sync_runs add constraint sync_runs_provider_check
  check (provider in ('trading212', 'monzo', 'lunchflow', 'fx', 'uas_csv', 'workbook_import'));

-- One row per card Lunch Flow returns. The household chooses which account each one feeds.
create table if not exists public.card_feeds (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references public.households (id) on delete cascade,
  connection_id  uuid not null references public.connections (id) on delete cascade,
  external_id    text not null,
  name           text not null,
  institution    text,
  status         text,
  currency       char(3),
  account_id     uuid references public.accounts (id) on delete set null,
  last_synced_at timestamptz,
  created_at     timestamptz not null default now(),
  unique (household_id, external_id),
  unique (account_id)
);

drop trigger if exists audit_card_feeds on public.card_feeds;
create trigger audit_card_feeds after insert or update or delete on public.card_feeds
  for each row execute function public.audit_row_change();

alter table public.card_feeds enable row level security;
alter table public.card_feeds force row level security;
drop policy if exists card_feeds_read on public.card_feeds;
create policy card_feeds_read on public.card_feeds for select to authenticated using (public.is_member(household_id));
drop policy if exists card_feeds_link on public.card_feeds;
create policy card_feeds_link on public.card_feeds for update to authenticated
  using (public.is_member(household_id))
  with check (
    public.is_member(household_id)
    and (account_id is null or exists (select 1 from public.accounts a where a.id = account_id and a.household_id = card_feeds.household_id))
  );
-- Members may only change which account a card feeds; everything else is written by the sync.
revoke all on public.card_feeds from anon, authenticated;
grant select on public.card_feeds to authenticated;
grant update (account_id) on public.card_feeds to authenticated;

-- The six-hourly scheduler now calls the card sync too.
create or replace function public.trigger_syncs()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare url text; secret text; fn text;
begin
  select decrypted_secret into url    from vault.decrypted_secrets where name = 'functions_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';
  if url is null or secret is null then return; end if;
  foreach fn in array array['t212-sync', 'monzo-sync', 'lunchflow-sync'] loop
    perform net.http_post(
      url     := url || '/' || fn,
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
      body    := '{}'::jsonb,
      timeout_milliseconds := 55000
    );
  end loop;
end;
$$;
revoke all on function public.trigger_syncs() from public, anon, authenticated;
