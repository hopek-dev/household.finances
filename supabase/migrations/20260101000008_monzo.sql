-- Monzo: per-person OAuth connections (tokens in Vault), OAuth state, transfer-marking rules.
-- One connection per person; it covers all of that person's Monzo accounts (current and joint).

-- ------------------------------------------------------------------ connections
alter table public.connections
  add column external_user_id  text,          -- Monzo user_id from the token response
  add column token_expires_at  timestamptz,   -- access token expiry (Monzo issues ~6 hour tokens)
  add column sync_cursor       timestamptz;   -- newest transaction time fetched, per connection

-- The browser may read these new status columns too (never the secret ids).
grant select (external_user_id, token_expires_at, sync_cursor) on public.connections to authenticated;

-- Which connection an auto-created account belongs to (Monzo accounts are discovered by the sync).
alter table public.accounts add column connection_id uuid references public.connections (id) on delete set null;

-- --------------------------------------------------------------------- rules
-- A rule can mark matching transactions as transfers (excluded from the budget) instead of categorising them.
alter table public.category_rules
  add column is_transfer boolean not null default false,
  alter column category_id drop not null,
  add constraint category_rules_target check (is_transfer or category_id is not null);

-- ------------------------------------------------------------------ oauth state
-- Binds an authorisation request to the signed-in person who started it. Service role only.
create table public.oauth_states (
  state        text primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null,
  owner        public.owner_t not null,
  label        text not null,
  expires_at   timestamptz not null default now() + interval '15 minutes',
  created_at   timestamptz not null default now()
);
alter table public.oauth_states enable row level security;
alter table public.oauth_states force row level security;
revoke all on public.oauth_states from authenticated, anon;

-- ------------------------------------------------------------- Vault: tokens
-- Service role only. Stores (or rotates) one connection's access + refresh tokens.
create function public.upsert_monzo_connection(
  p_household_id uuid, p_label text, p_owner public.owner_t, p_monzo_user_id text,
  p_access text, p_refresh text, p_expires_at timestamptz
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  cid uuid; access_id uuid; refresh_id uuid;
begin
  if coalesce(p_access, '') = '' then raise exception 'access token is required'; end if;
  select id, api_key_secret_id, api_secret_secret_id into cid, access_id, refresh_id
  from public.connections where household_id = p_household_id and label = p_label;

  if cid is null then
    access_id  := vault.create_secret(p_access, 'conn:' || p_label || ':access_token', 'Monzo access token');
    refresh_id := case when p_refresh is null then null
                       else vault.create_secret(p_refresh, 'conn:' || p_label || ':refresh_token', 'Monzo refresh token') end;
    insert into public.connections (household_id, provider, label, owner, api_key_secret_id, api_secret_secret_id,
                                    external_user_id, token_expires_at)
    values (p_household_id, 'monzo', p_label, p_owner, access_id, refresh_id, p_monzo_user_id, p_expires_at)
    returning id into cid;
  else
    perform vault.update_secret(access_id, p_access);
    if p_refresh is not null then
      if refresh_id is null then
        refresh_id := vault.create_secret(p_refresh, 'conn:' || p_label || ':refresh_token', 'Monzo refresh token');
      else
        perform vault.update_secret(refresh_id, p_refresh);
      end if;
    end if;
    update public.connections
       set owner = p_owner, external_user_id = p_monzo_user_id, token_expires_at = p_expires_at,
           api_secret_secret_id = refresh_id, status = 'active', last_error = null
     where id = cid;
  end if;
  return cid;
end;
$$;

-- After a refresh: both tokens change (the old refresh token is invalidated by Monzo).
create function public.update_monzo_tokens(p_connection_id uuid, p_access text, p_refresh text, p_expires_at timestamptz)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare access_id uuid; refresh_id uuid; lbl text;
begin
  select api_key_secret_id, api_secret_secret_id, label into access_id, refresh_id, lbl
  from public.connections where id = p_connection_id and provider = 'monzo';
  if access_id is null then raise exception 'Unknown Monzo connection'; end if;
  perform vault.update_secret(access_id, p_access);
  if p_refresh is not null then
    if refresh_id is null then
      refresh_id := vault.create_secret(p_refresh, 'conn:' || lbl || ':refresh_token', 'Monzo refresh token');
      update public.connections set api_secret_secret_id = refresh_id where id = p_connection_id;
    else
      perform vault.update_secret(refresh_id, p_refresh);
    end if;
  end if;
  update public.connections set token_expires_at = p_expires_at where id = p_connection_id;
end;
$$;

create function public.get_monzo_tokens(p_connection_id uuid)
returns table (access_token text, refresh_token text, token_expires_at timestamptz, external_user_id text)
language sql security definer
set search_path = ''
as $$
  select a.decrypted_secret, r.decrypted_secret, c.token_expires_at, c.external_user_id
  from public.connections c
  join vault.decrypted_secrets a on a.id = c.api_key_secret_id
  left join vault.decrypted_secrets r on r.id = c.api_secret_secret_id
  where c.id = p_connection_id and c.provider = 'monzo';
$$;

revoke all on function public.upsert_monzo_connection(uuid, text, public.owner_t, text, text, text, timestamptz),
  public.update_monzo_tokens(uuid, text, text, timestamptz), public.get_monzo_tokens(uuid) from public, anon, authenticated;
grant execute on function public.upsert_monzo_connection(uuid, text, public.owner_t, text, text, text, timestamptz),
  public.update_monzo_tokens(uuid, text, text, timestamptz), public.get_monzo_tokens(uuid) to service_role;

-- Monzo reuses the six-hourly scheduler: trigger_t212_sync becomes trigger_syncs and calls both functions.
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
  foreach fn in array array['t212-sync', 'monzo-sync'] loop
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

select cron.unschedule('t212-sync');
select cron.schedule('household-syncs', '0 */6 * * *', 'select public.trigger_syncs()');
drop function public.trigger_t212_sync();
