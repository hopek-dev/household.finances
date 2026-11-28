-- pgTAP: RLS isolates households, blocks anon, and every public table has RLS on.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

-- two households; each has one allowed email, and signing up adds the member automatically
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.allowed_emails (household_id, email, display_name) values
  ('10000000-0000-0000-0000-00000000000a', 'a@example.com', 'Hope'),
  ('10000000-0000-0000-0000-00000000000b', 'b@example.com', 'Hope'),
  ('10000000-0000-0000-0000-00000000000a', 'C@Example.COM', 'Vanessa');
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');

-- allow-list gate on auth.users
select is((select count(*)::int from public.household_members where user_id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1')), 2,
  'signing up an allowed email adds the household member');
select throws_ok(
  $$insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'stranger@example.com')$$,
  'P0001', 'email_not_allowed', 'an email that is not on the list cannot create an account');
select throws_ok(
  $$insert into auth.users (id, instance_id, aud, role, email) values ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a+x@example.com')$$,
  'P0001', 'email_not_allowed', 'plus-address variants are not accepted');
select throws_ok(
  $$insert into auth.users (id, instance_id, aud, role) values ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated')$$,
  'P0001', 'email_not_allowed', 'a user without an email (phone or anonymous) is refused');
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'c@example.com');
select is((select display_name::text from public.household_members where user_id = '00000000-0000-0000-0000-0000000000c1'), 'Vanessa',
  'email matching is case-insensitive and picks up the listed member');
delete from public.allowed_emails where email = 'c@example.com';
select is((select count(*)::int from public.household_members where user_id = '00000000-0000-0000-0000-0000000000c1'), 0,
  'removing an email from the list revokes household access');
insert into public.accounts (household_id, name, owner, type) values
  ('10000000-0000-0000-0000-00000000000a', 'A cash', 'Hope', 'cash'),
  ('10000000-0000-0000-0000-00000000000b', 'B cash', 'Hope', 'cash');
insert into public.statement_sources (household_id, account_id, name, kind)
  select household_id, id, name || ' statements', 'bank' from public.accounts where name in ('A cash', 'B cash');
insert into public.loans (id, household_id, name, owner, currency, open_date) values
  ('30000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'A loan', 'Hope', 'USD', '2022-01-01'),
  ('30000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'B loan', 'Hope', 'USD', '2022-01-01');
insert into public.loan_imports (household_id, loan_id, file_name, file_hash) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'a.csv', 'h'),
  ('10000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 'b.csv', 'h');
insert into public.connections (id, household_id, provider, label, owner, api_key_secret_id, api_secret_secret_id) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'trading212', 'A conn', 'Hope', gen_random_uuid(), gen_random_uuid()),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'trading212', 'B conn', 'Hope', gen_random_uuid(), gen_random_uuid());
insert into public.positions (household_id, connection_id, ticker, quantity) values
  ('10000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', 'AAA', 1),
  ('10000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000b', 'BBB', 1);

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'every public table has RLS enabled');

-- user A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

select is((select count(*)::int from public.allowed_emails), 1, 'A sees only their household allow-list');
select throws_ok($$insert into public.allowed_emails (email, display_name) values ('x@example.com', 'Vanessa')$$, '42501', null,
  'clients cannot edit the allow-list');

select is((select count(*)::int from public.accounts), 1, 'A sees only their household accounts');
select is((select name from public.accounts), 'A cash', 'and it is theirs');
select is((select count(*)::int from public.households), 1, 'A sees only their household');

select throws_ok(
  $$insert into public.accounts (household_id, name, owner, type) values ('10000000-0000-0000-0000-00000000000b', 'sneaky', 'Hope', 'cash')$$,
  '42501', null, 'A cannot insert into household B');

update public.accounts set name = 'hacked' where household_id = '10000000-0000-0000-0000-00000000000b';

select throws_ok(
  $$insert into public.households (name) values ('mine now')$$, '42501', null, 'clients cannot create households');
select throws_ok(
  $$insert into public.audit_log (action, table_name) values ('INSERT', 'x')$$, '42501', null, 'clients cannot write the audit log');

-- Trading 212 connections: status is readable, the Vault secret ids and credentials are not
select is((select count(*)::int from public.connections), 1, 'A sees only their own connection');
select throws_ok($$select api_key_secret_id from public.connections$$, '42501', null, 'secret ids are not readable by clients');
select throws_ok($$select * from public.connections$$, '42501', null, 'select * on connections is refused');
select throws_ok($$delete from public.positions$$, '42501', null, 'clients cannot write positions');
select throws_ok($$select * from public.get_connection_credentials('20000000-0000-0000-0000-00000000000a')$$, '42501', null,
  'clients cannot read credentials');

-- Loan statements: identical lines are separate transactions (occurrence), the same occurrence is a duplicate
select is((select count(*)::int from public.loan_imports), 1, 'A sees only their own loan imports');
select lives_ok($$insert into public.loan_transactions (household_id, loan_id, date, description, interest, occurrence) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', '2026-01-01', 'Interest Accrual', 5, 1),
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', '2026-01-01', 'Interest Accrual', 5, 2)$$,
  'two identical lines on one day are both kept when numbered');
select throws_ok($$insert into public.loan_transactions (household_id, loan_id, date, description, interest, occurrence) values
  ('10000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', '2026-01-01', 'Interest Accrual', 5, 1)$$,
  '23505', null, 'the same line with the same occurrence is a duplicate');

-- Statement uploads: sources and import history are household-scoped
select is((select count(*)::int from public.statement_sources), 1, 'A sees only their own statement sources');
select throws_ok($$insert into public.statement_sources (household_id, account_id, name) select '10000000-0000-0000-0000-00000000000b', id, 'sneaky' from public.accounts where name = 'A cash'$$,
  '42501', null, 'A cannot add a statement source to household B');

-- Monzo: OAuth state and token functions are service-role only; rules need a target
select throws_ok($$select * from public.oauth_states$$, '42501', null, 'clients cannot read OAuth state');
select throws_ok($$select * from public.get_monzo_tokens('20000000-0000-0000-0000-00000000000a')$$, '42501', null, 'clients cannot read Monzo tokens');
select throws_ok($$select public.update_monzo_tokens('20000000-0000-0000-0000-00000000000a', 'a', 'b', now())$$, '42501', null, 'clients cannot write Monzo tokens');
select throws_ok($$insert into public.category_rules (match_field, match_value) values ('description', 'x')$$, '23514', null,
  'a rule must either set a category or mark transfers');

-- audit trigger fires on manual edit
update public.accounts set notes = 'edited' where name = 'A cash';
select is((select count(*)::int from public.audit_log where table_name = 'accounts' and action = 'UPDATE'), 1,
  'manual edit is audited and visible to the owner');

-- the cross-household update above must not have touched B (checked as table owner)
reset role;
select is((select name from public.accounts where household_id = '10000000-0000-0000-0000-00000000000b'), 'B cash',
  'A cannot update household B rows');

-- anon sees nothing
set local role anon;
select throws_ok($$select * from public.accounts$$, '42501', null, 'anon has no access');

select * from finish();
rollback;
