-- The six-hourly scheduler also updates exchange rates. Safe to run more than once.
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
  -- Rates first, so balances synced after them are converted at the newest ones.
  foreach fn in array array['fx-sync', 't212-sync', 'monzo-sync', 'lunchflow-sync'] loop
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
