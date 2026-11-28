-- Trading 212 connections, positions, Vault-backed credentials and the sync schedule.
-- Credentials live only in Supabase Vault. Clients can read connection status, never the secret ids,
-- and only service-role code (the Edge Functions and scripts/) can read or write the secrets.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ---------------------------------------------------------------- connections
create table public.connections (
  id                    uuid primary key default gen_random_uuid(),
  household_id          uuid not null references public.households (id) on delete cascade,
  provider              text not null check (provider in ('trading212', 'monzo')),
  label                 text not null,
  owner                 public.owner_t not null,
  environment           text not null default 'live' check (environment in ('live', 'demo')),
  account_id            uuid references public.accounts (id) on delete set null,
  -- ids of rows in vault.secrets (no FK: the vault schema is not ours)
  api_key_secret_id     uuid,
  api_secret_secret_id  uuid,
  status                text not null default 'active' check (status in ('active', 'error', 'disabled')),
  last_synced_at        timestamptz,
  last_error            text,
  created_at            timestamptz not null default now(),
  unique (household_id, label)
);
create index on public.connections (household_id);

alter table public.sync_runs
  add constraint sync_runs_connection_fk foreign key (connection_id) references public.connections (id) on delete set null;

-- ------------------------------------------------------------------ positions
-- One row per open position per connection; replaced on every sync. Field names follow the
-- Trading 212 Position schema (docs.trading212.com/api, GET /equity/positions).
create table public.positions (
  id                  uuid primary key default gen_random_uuid(),
  household_id        uuid not null references public.households (id) on delete cascade,
  connection_id       uuid not null references public.connections (id) on delete cascade,
  account_id          uuid references public.accounts (id) on delete set null,
  ticker              text not null,
  isin                text,
  name                text,
  instrument_currency char(3),
  quantity            numeric(28,10) not null,
  average_price_paid  numeric(24,8),
  current_price       numeric(24,8),
  opened_at           timestamptz,
  -- wallet impact: value in the account's own currency
  wallet_currency     char(3),
  current_value       numeric(18,4),
  total_cost          numeric(18,4),
  unrealized_pl       numeric(18,4),
  fx_impact           numeric(18,4),
  synced_at           timestamptz not null default now(),
  unique (connection_id, ticker)
);
create index on public.positions (household_id);

create trigger audit_connections after insert or update or delete on public.connections
  for each row execute function public.audit_row_change();

-- ------------------------------------------------------------------------ RLS
alter table public.connections enable row level security;
alter table public.connections force row level security;
create policy connections_read on public.connections for select to authenticated using (public.is_member(household_id));

alter table public.positions enable row level security;
alter table public.positions force row level security;
create policy positions_read on public.positions for select to authenticated using (public.is_member(household_id));

-- Read-only for clients; written by Edge Functions / scripts using the service role.
revoke all on public.connections, public.positions from authenticated;
grant select on public.positions to authenticated;
-- Column-level: the Vault secret ids are not exposed to the browser.
grant select (id, household_id, provider, label, owner, environment, account_id, status, last_synced_at, last_error, created_at)
  on public.connections to authenticated;

-- ------------------------------------------------------- Vault credential access
-- Service role only. Stores a key + secret pair as two Vault secrets; re-running with the same label rotates them.
create function public.upsert_t212_connection(
  p_account_id uuid, p_label text, p_owner public.owner_t, p_environment text, p_api_key text, p_api_secret text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  hid uuid;
  cid uuid;
  key_id uuid;
  secret_id uuid;
begin
  select household_id into hid from public.accounts where id = p_account_id;
  if hid is null then raise exception 'Unknown account %', p_account_id; end if;
  if coalesce(p_api_key, '') = '' or coalesce(p_api_secret, '') = '' then raise exception 'API key and secret are required'; end if;

  select id, api_key_secret_id, api_secret_secret_id into cid, key_id, secret_id
  from public.connections where household_id = hid and label = p_label;

  if cid is null then
    key_id    := vault.create_secret(p_api_key,    'conn:' || p_label || ':api_key',    'Trading 212 API key');
    secret_id := vault.create_secret(p_api_secret, 'conn:' || p_label || ':api_secret', 'Trading 212 API secret');
    insert into public.connections (household_id, provider, label, owner, environment, account_id, api_key_secret_id, api_secret_secret_id)
    values (hid, 'trading212', p_label, p_owner, p_environment, p_account_id, key_id, secret_id)
    returning id into cid;
  else
    perform vault.update_secret(key_id,    p_api_key);
    perform vault.update_secret(secret_id, p_api_secret);
    update public.connections
       set owner = p_owner, environment = p_environment, account_id = p_account_id, status = 'active', last_error = null
     where id = cid;
  end if;
  return cid;
end;
$$;

create function public.get_connection_credentials(p_connection_id uuid)
returns table (api_key text, api_secret text, environment text)
language sql security definer
set search_path = ''
as $$
  select k.decrypted_secret, s.decrypted_secret, c.environment
  from public.connections c
  join vault.decrypted_secrets k on k.id = c.api_key_secret_id
  join vault.decrypted_secrets s on s.id = c.api_secret_secret_id
  where c.id = p_connection_id;
$$;

revoke all on function public.upsert_t212_connection(uuid, text, public.owner_t, text, text, text) from public, anon, authenticated;
revoke all on function public.get_connection_credentials(uuid) from public, anon, authenticated;
grant execute on function public.upsert_t212_connection(uuid, text, public.owner_t, text, text, text) to service_role;
grant execute on function public.get_connection_credentials(uuid) to service_role;

-- --------------------------------------------------------------- sync schedule
-- pg_cron calls the Edge Function through pg_net. The URL and a shared secret live in Vault, set by
-- scripts/configure_sync.ts; until then the job does nothing.
create function public.configure_sync(p_functions_url text, p_cron_secret text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare existing uuid;
begin
  select id into existing from vault.secrets where name = 'functions_url';
  if existing is null then perform vault.create_secret(p_functions_url, 'functions_url', 'Edge Functions base URL');
  else perform vault.update_secret(existing, p_functions_url); end if;

  select id into existing from vault.secrets where name = 'cron_secret';
  if existing is null then perform vault.create_secret(p_cron_secret, 'cron_secret', 'Shared secret for scheduled syncs');
  else perform vault.update_secret(existing, p_cron_secret); end if;
end;
$$;

create function public.trigger_t212_sync()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  url text;
  secret text;
begin
  select decrypted_secret into url    from vault.decrypted_secrets where name = 'functions_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cron_secret';
  if url is null or secret is null then return; end if;
  perform net.http_post(
    url     := url || '/t212-sync',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
    body    := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
end;
$$;

revoke all on function public.configure_sync(text, text), public.trigger_t212_sync() from public, anon, authenticated;
grant execute on function public.configure_sync(text, text) to service_role;

-- Every six hours. Trading 212 allows 1 request / 5 s on account summary, per account.
select cron.schedule('t212-sync', '0 */6 * * *', 'select public.trigger_t212_sync()');
