-- pgTAP: RLS isolates households, blocks anon, and every public table has RLS on.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

-- two households, one user each
insert into auth.users (id, instance_id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.com'),
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.com');
insert into public.households (id, name) values
  ('10000000-0000-0000-0000-00000000000a', 'A'), ('10000000-0000-0000-0000-00000000000b', 'B');
insert into public.household_members (user_id, household_id, display_name) values
  ('00000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-00000000000a', 'Hope'),
  ('00000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-00000000000b', 'Hope');
insert into public.accounts (household_id, name, owner, type) values
  ('10000000-0000-0000-0000-00000000000a', 'A cash', 'Hope', 'cash'),
  ('10000000-0000-0000-0000-00000000000b', 'B cash', 'Hope', 'cash');

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0, 'every public table has RLS enabled');

-- user A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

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
