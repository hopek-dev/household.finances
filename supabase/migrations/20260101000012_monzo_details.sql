-- Readable details from Monzo: the merchant's name, category and emoji, and the note typed in the Monzo app.
-- Safe to run more than once.
alter table public.transactions
  add column if not exists merchant_name     text,
  add column if not exists merchant_category text,
  add column if not exists merchant_emoji    text,
  add column if not exists monzo_notes       text;

-- Re-read the last 89 days on the next sync, so notes on transactions already imported are filled in.
update public.connections
   set sync_cursor = now() - interval '89 days'
 where provider = 'monzo' and sync_cursor > now() - interval '89 days';
