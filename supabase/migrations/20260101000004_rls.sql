-- Row Level Security: every row belongs to a household; users only see their own household.

do $$
declare
  t text;
  household_tables text[] := array[
    'accounts', 'fx_rates', 'balance_snapshots', 'assumptions',
    'income_sources', 'tax_years', 'categories', 'budget_plans', 'monthly_actual_overrides',
    'planned_investments', 'transactions', 'category_rules',
    'pension_pots', 'loans', 'loan_transactions',
    'venues', 'venue_quote_items', 'venue_discounts', 'venue_payment_schedule', 'wedding',
    'wedding_budget_items', 'guests', 'fx_curve_inputs', 'zero_rates', 'planned_asset_sales', 'scenarios'
  ];
begin
  foreach t in array household_tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (public.is_member(household_id)) with check (public.is_member(household_id))',
      t || '_household', t);
  end loop;
end $$;

-- Read-only for clients; written by triggers (audit_log) or Edge Functions with the service role (sync_runs).
alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;
create policy audit_log_read on public.audit_log for select to authenticated
  using (household_id is not null and public.is_member(household_id));

alter table public.sync_runs enable row level security;
alter table public.sync_runs force row level security;
create policy sync_runs_read on public.sync_runs for select to authenticated
  using (public.is_member(household_id));

alter table public.households enable row level security;
alter table public.households force row level security;
create policy households_read on public.households for select to authenticated using (public.is_member(id));

alter table public.household_members enable row level security;
alter table public.household_members force row level security;
create policy members_read on public.household_members for select to authenticated using (public.is_member(household_id));
-- No client write policies on households / household_members: membership is created only by scripts/bootstrap.ts.

-- Nothing is reachable anonymously.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;

-- Clients cannot rewrite history or fake syncs.
revoke insert, update, delete, truncate on public.audit_log, public.sync_runs, public.households, public.household_members from authenticated;

-- Guard: fail the migration if any public table is missing RLS.
do $$
declare missing text;
begin
  select string_agg(c.relname, ', ') into missing
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;
  if missing is not null then
    raise exception 'RLS not enabled on: %', missing;
  end if;
end $$;
