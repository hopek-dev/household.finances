-- Seed reference data for a new household from the workbook (Setup, Inputs, Tax Calculator, FX, Budget).
-- Called once per household by scripts/bootstrap.ts using the service role. Idempotent.

create function public.seed_household(hid uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Categories: Budget grid rows 7-12 (income) and 18-52 (expenses), in sheet order.
  insert into public.categories (household_id, name, kind, "group", dashboard_group, sort_order)
  select hid, v.name, v.kind::public.category_kind_t, v.grp::public.category_group_t, v.dash, v.ord
  from (values
    ('Salary - Hope',         'income',  null,            null,             10),
    ('Salary - Vanessa',      'income',  null,            null,             20),
    ('Bonus - Hope',          'income',  null,            null,             30),
    ('Bonus - Vanessa',       'income',  null,            null,             40),
    ('Interest & Dividends',  'income',  null,            null,             50),
    ('Other Income',          'income',  null,            null,             60),
    ('Mortgage',                       'expense', 'required',      'Housing',         110),
    ('Student Loan Repayment',         'expense', 'required',      'Debt Repayments', 120),
    ('Council Tax',                    'expense', 'required',      'Housing',         130),
    ('Family Support',                 'expense', 'required',      'Family Support',  140),
    ('Electricity/Gas',                'expense', 'required',      'Utilities',       150),
    ('Groceries',                      'expense', 'required',      'Food & Dining',   160),
    ('Transport',                      'expense', 'required',      'Transport',       170),
    ('Home Repairs/Maintenance',       'expense', 'required',      'Housing',         180),
    ('Internet',                       'expense', 'required',      'Utilities',       190),
    ('Phone',                          'expense', 'required',      'Utilities',       200),
    ('Water',                          'expense', 'required',      'Utilities',       210),
    ('TV Licence',                     'expense', 'required',      'Utilities',       220),
    ('Car Repairs / Maintenance',      'expense', 'required',      'Car',             230),
    ('Petrol',                         'expense', 'required',      'Car',             240),
    ('House Insurance',                'expense', 'required',      'Housing',         250),
    ('Car Insurance',                  'expense', 'required',      'Car',             260),
    ('Car Road Tax',                   'expense', 'required',      'Car',             270),
    ('Bank/Credit Card Fees',          'expense', 'required',      'Debt Repayments', 280),
    ('Charity',                        'expense', 'required',      'Lifestyle',       290),
    ('Pension Contributions',          'expense', 'required',      null,              300),
    ('Childcare',                      'expense', 'required',      null,              310),
    ('Wedding Expenses',               'expense', 'required',      null,              320),
    ('Credit Card Payment',            'expense', 'required',      null,              330),
    ('Dining Out/Takeaway',            'expense', 'discretionary', 'Food & Dining',   410),
    ('Travel & Holidays',              'expense', 'discretionary', null,              420),
    ('Subscriptions',                  'expense', 'discretionary', 'Lifestyle',       430),
    ('Personal Care (Includes Gym)',   'expense', 'discretionary', 'Lifestyle',       440),
    ('Shopping',                       'expense', 'discretionary', null,              450),
    ('Gifts',                          'expense', 'discretionary', 'Lifestyle',       460),
    ('Uber/Taxi',                      'expense', 'discretionary', null,              470),
    ('Entertainment',                  'expense', 'discretionary', null,              480),
    ('Other',                          'expense', 'discretionary', null,              490)
  ) as v(name, kind, grp, dash, ord)
  on conflict (household_id, name) do nothing;

  -- Tax year 2025/26 (England), Tax Calculator!B6:B17. Rates were hard-coded in the workbook formulas.
  insert into public.tax_years (household_id, start_year, personal_allowance, pa_taper_threshold, basic_limit, higher_limit,
                                basic_rate, higher_rate, additional_rate,
                                ni_primary_threshold, ni_upper_earnings, ni_main_rate, ni_upper_rate)
  values (hid, 2025, 12570, 100000, 37700, 125140, 0.20, 0.40, 0.45, 12570, 50270, 0.08, 0.02)
  on conflict (household_id, start_year) do nothing;

  -- Currencies (FX tab). Rates are loaded by the FX job / workbook import, not hard-coded here.
  -- GBP base rate of 1 so every conversion has a row.
  insert into public.fx_rates (household_id, currency, rate_to_gbp, as_of, source)
  values (hid, 'GBP', 1, current_date, 'base')
  on conflict (household_id, currency, as_of) do nothing;

  -- Assumptions (Inputs rows 74-90, 94-103). Dead cells (B27, B75, B98, B101) are deliberately not seeded.
  insert into public.assumptions (household_id, key, value_type, value_numeric, value_text, effective_from, notes)
  select hid, v.key, v.vt, v.num, v.txt, date '2026-01-01', v.note
  from (values
    ('cash_growth',               'rate',    0.02::numeric,       null::text, 'Annual, savings interest'),
    ('investment_growth',         'rate',    0.10,                null, 'Annual, stocks and shares'),
    ('pension_growth',            'rate',    0.10,                null, 'Workbook links this to investment_growth'),
    ('home_growth',               'rate',    0.03,                null, 'UK property'),
    ('other_property_growth',     'rate',    0.03,                null, 'Ghana land / Sojourn'),
    ('mortgage_rate',             'rate',    0.0506,              null, 'Annual'),
    ('inflation',                 'rate',    0.02,                null, 'Also used for real net worth'),
    ('income_growth',             'rate',    0.05,                null, 'Salary and contribution growth'),
    ('bonus_growth',              'rate',    0.03,                null, 'Bonus growth (budget income projection)'),
    ('cash_buffer_months',        'integer', 3,                   null, 'Cash held; surplus above this is invested'),
    ('mortgage_monthly_payment',  'amount',  2183.45,             null, 'GBP'),
    ('hope_loan_rate',            'rate',    0.048821722629055715, null, 'Seeded from the workbook; recomputed from loan actuals'),
    ('vanessa_loan_rate',         'rate',    0.05,                null, 'Monthly accrual'),
    ('hope_loan_monthly_payment', 'amount',  1500,                null, 'GBP'),
    ('vanessa_loan_monthly_payment','amount',170,                 null, 'GBP, starts once Hope loan is cleared'),
    ('hope_loan_annual_lump',     'amount',  10000,               null, 'May lump sum, GBP'),
    ('loan1_payment_after_sales', 'amount',  500,                 null, 'Debt Paydown scenario, after last sale'),
    ('loan2_payment_after_sales', 'amount',  1000,                null, 'Debt Paydown scenario, after last sale'),
    ('loan_payoff_target_months', 'integer', 24,                  null, 'Payoff scenario target'),
    ('hope_employer_pension_pct', 'rate',    0.125,               null, 'Of Hope base salary'),
    ('vanessa_employer_pension_pct','rate',  0,                   null, 'Update when known'),
    ('hope_years_to_retirement',  'integer', 15,                  null, null),
    ('vanessa_years_to_retirement','integer',15,                  null, 'Placeholder'),
    ('asset_sale_scenario',       'text',    null,                'stocks_shares', 'debt_paydown | stocks_shares'),
    ('stale_balance_days',        'integer', 30,                  null, 'Update-balances checklist threshold')
  ) as v(key, vt, num, txt, note)
  on conflict (household_id, key, effective_from) do nothing;

  insert into public.wedding (household_id) values (hid) on conflict (household_id) do nothing;
  insert into public.fx_curve_inputs (household_id) values (hid) on conflict (household_id) do nothing;
end;
$$;

revoke all on function public.seed_household(uuid) from public, anon, authenticated;
