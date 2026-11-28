# Plan and decisions

## Decisions on workbook discrepancies (approved: "proceed with your recommendations")

See [workbook-logic.md §6](workbook-logic.md) for the findings.

| # | Decision |
|---|---|
| D1 | One tax function (salary and bonus sacrifice applied), parametrised by tax year, used for both people and in projections. |
| D2 | Budget year is May to April; actuals come only from transactions or overrides; YTD runs to the last completed month. |
| D3 | One uniform wealth-model formula (the years 1-14 logic). A test records the diff against the workbook for years 15-30. |
| D4 | Asset sales are deducted at sale-month value; the workbook behaviour is kept behind a flag for tests. |
| D5 | One FX table; GBPUSD curve spot defaults to the live rate. |
| D6 | Loan rate = balance-weighted 12-month implied APR across both loans. |
| D7 | **Out of scope:** the wedding module (budget, venues, quote builder, guest list) is excluded from the app and the workbook import. |
| D8 | Store employer % and derive the monthly figure. |
| D9 | Owner "Both" maps to Joint; `other_property` added as an account type. |
| D10-11 | Seed only live assumptions; replace the pasted baseline row with saved scenarios. |

Phase 1 consequences: `accounts.type` includes `other_property`; `tax_years` has rate columns; `scenarios` table exists; the seeded "Other" income category is named **Other Income** to avoid clashing with the expense "Other".

Wedding is excluded: no wedding tables, screens or import. The budget category "Wedding Expenses" (plan 0, no actuals) is also dropped.

## Phases (stop for review after each)

1. Scaffold, Supabase, auth, schema + RLS + seed, CI. **Done.**
2. Finance library ported with unit tests against workbook values. **Done.**
3. Accounts, manual balances, FX, dashboard, workbook import and reconciliation. **Done, awaiting review.**
4. Trading 212 (multi-account) and Investments screen.
5. Monzo (multi-user, multi-account), transactions, rules, budget actuals.
6. Pensions, wealth model, tax, student loans, loan CSV import, GBPUSD tool.
7. Polish: responsive, loading/error/empty states, accessibility, export.

## Known Phase 1 limitations
- Child tables carry their own `household_id`; RLS checks that column, and foreign keys do not also force the parent to be in the same household. Acceptable for two trusted users; revisit with composite FKs if the app ever opens up.
- `connections` (T212/Monzo, Vault secret ids) and `positions` are added in phases 4-5, with the Vault design reviewed first.
- `supabase db lint` and the CI `database` job have not run on GitHub yet; the same commands pass locally.

## Phase 2 notes
- `src/lib/finance` is pure TypeScript on `decimal.js` (no React or Supabase imports): fx, net worth, tax, pensions, wealth model, student loans and payoff scenarios, loan actuals and implied APR, GBPUSD forward curve, budget savings plan.
- Every golden value in workbook-logic.md section 5 is asserted, except those that need the 485-row loan ledger (covered by a synthetic ledger now, real data in phase 6) and the budget grid (phase 5).
- New finding D13: Vanessa's cached loan figures come from a workbook bug; the port uses the intended rule and a fixture pins the workbook numbers.
- Years 1-14 of the wealth model match the workbook to the penny; years 15-30 match only with `formula: 'legacy-late-years'`. The default `uniform` formula is higher there because the freed-up loan payment is kept (D3).
- Rounded spec numbers: FX rates must be the workbook's full-precision values (GHS 0.06680400907937828, not 0.066804).

## Phase 3 notes
- Screens: Dashboard (net worth, assets, liabilities, investable, illiquid, USD view, by-owner table, by-type chart, stale-data warnings), Accounts (register, add, archive, record today's balance), FX (rates in force, set a rate, history).
- Balances are the latest snapshot per account revalued at the FX rate in force. The latest manual override beats any automatic rate; otherwise the newest rate wins. Stale threshold is the `stale_balance_days` assumption.
- Workbook import covers accounts, FX rates and balances only; income, budget, pensions and loans are imported by the phases that use them. `npm run reconcile` checks the database against the workbook's cached Dashboard figures to 1p (FX rates are stored at 8 decimal places).
- Not done, by decision: automatic FX fetching. The workbook sources GHS from Xe, which the free ECB-based feeds do not carry, so I need your choice of source before building an Edge Function. FX is manual for now and flagged when stale.
- Settings (assumptions editor) moves to phase 6, where the assumptions are used.
- Local dev: the Storage service is disabled in `supabase/config.toml` (unused, and its health check kept failing); the auth email rate limit is raised for e2e.
