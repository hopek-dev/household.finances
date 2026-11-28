-- Local development only (runs on `supabase db reset`, never on `db push`).
-- These addresses may sign in locally; the magic link arrives in Mailpit (http://127.0.0.1:58324).
insert into public.allowed_emails (email, display_name) values
  ('hope@example.test', 'Hope'),
  ('vanessa@example.test', 'Vanessa');
