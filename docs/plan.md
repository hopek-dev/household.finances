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

Phase 1 consequences (the bootstrap script described in phase 1 has since been replaced by the `allowed_emails` table, see below): `accounts.type` includes `other_property`; `tax_years` has rate columns; `scenarios` table exists; the seeded "Other" income category is named **Other Income** to avoid clashing with the expense "Other".

Wedding is excluded: no wedding tables, screens or import. The budget category "Wedding Expenses" (plan 0, no actuals) is also dropped.

## Phases (stop for review after each)

1. Scaffold, Supabase, auth, schema + RLS + seed, CI. **Done.**
2. Finance library ported with unit tests against workbook values. **Done.**
3. Accounts, manual balances, FX, dashboard, workbook import and reconciliation. **Done.**
4. Trading 212 (multi-account) and Investments screen. **Done, awaiting review.**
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

## Phase 4 notes
- Source of facts: docs.trading212.com/api (beta, v0): base URLs, HTTP Basic auth, `GET /equity/account/summary` (1 request / 5 s) and `GET /equity/positions` (1 request / 1 s). The client allow-lists those two paths, hard-codes GET, refuses redirects and paces calls to the documented limits. Tests pin that every order, pie and export path is blocked.
- Vault design: `connections` holds Vault secret ids only; `upsert_t212_connection` and `get_connection_credentials` are `service_role`-only SQL functions; clients read connection status through column grants that exclude the secret ids. Keys are entered with `scripts/connect_t212.ts` from your machine, not in the browser (the brief says no keys reach the browser).
- Multiple accounts = multiple connections, each with its own key pair, linked to one existing account. The docs do not say whether one key can span accounts, so the design does not rely on it. Trading 212's API excludes CFD accounts; that account stays manual.
- Balance rule: `totalValue` is documented ambiguously ("Investments value"). A sync compares it with cash + investments; if they differ it stores cash + investments and marks the run `partial` with the numbers, so the first real sync tells us which reading is true.
- Positions are replaced per sync; the schedule is every six hours via `pg_cron` + `pg_net`, configured by `scripts/configure_sync.ts` (URL and shared secret in Vault).
- Tested against a local mock that follows the documented shapes (and records every request: only GETs arrive). Not yet run against the real API.
- Tooling: the global Supabase CLI here is 2.54.11 but `config.toml` needs 3.x (`local_smtp`); `db:types` pins 3.4.0.

## Access control change (after phase 4)
- Replaced `scripts/bootstrap.ts` with an `allowed_emails` table. Sign-ups are on, a `before insert` trigger on `auth.users` refuses any email not listed (so no account and no email for strangers), and an `after insert` trigger adds the listed person to the household. Deleting a row revokes household access. Edited from the dashboard; read-only in the app.
- Trade-off accepted: sign-ups are switched on, so the trigger is the only gate. pgTAP covers unknown, plus-address, case-variant and email-less users, membership creation and revocation, and that clients cannot edit the list.
