# Plan and decisions

## Decisions on workbook discrepancies (approved: "proceed with your recommendations")

See [workbook-logic.md §6](workbook-logic.md) for the findings.

| # | Decision |
|---|---|
| D1 | One tax function (salary and bonus sacrifice applied), parametrised by tax year, used for both people and in projections. |
| D2 | Budget year is January to December (changed from May to April on 2026-11-29 at the user's request); actuals come only from transactions or overrides; YTD runs to the last completed month. |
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
4. Trading 212 (multi-account) and Investments screen. **Done.**
5. Monzo (multi-user, multi-account), transactions, rules, budget actuals. **Done.**
6. Pensions, wealth model, tax, student loans, loan CSV import, GBPUSD tool, settings. **Done, awaiting review.**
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

## Phase 5 notes
- Source of facts: docs.monzo.com (single page). Authorisation-code OAuth; tokens ~6 hours; refresh tokens only for confidential clients and rotated on every refresh (the new pair is stored at once; a `running` guard stops two syncs racing on a one-shot refresh token). Data client is GET-only with an allow-list of `/accounts`, `/balance`, `/transactions`, `/ping/whoami`; pot deposit/withdraw, feed, webhooks, attachments, receipts and transaction PATCH are unreachable and tested. The only POST is the OAuth token call, with its two documented grant types.
- Not stated in the docs, so designed around rather than assumed: account type (classified by calling `/accounts` once per documented `account_type` filter), transaction ordering and cursors (time windows, any full page is split), pot-transfer representation (rules mark them as transfers), rate limits (gentle pacing, 429 stops the run and retries next time), what a call returns before the app approves (any 401/403 gives an actionable message), units of pot balances (not used: pots are the difference between `total_balance` and `balance`).
- Balance = `total_balance` (account plus pots). Transactions: declined payments are skipped; pending ones are stored and updated when they settle (a one-week overlap is re-read each run); the date is the London calendar date.
- Rules: first match by priority wins; suggestions (from recategorising by hand) apply only once approved; a rule can mark transfers. Existing categories are never overwritten by a sync.
- Budget (D2): January to December; plan = annual / 12; actual = categorised transactions, or a manual override for a month; transfers and uncategorised never count; year to date ends at the last completed month. Bonus lines have no monthly plan. The workbook import brings the plan (income 105,098.04, expenses 75,464.90, matching Budget!B13/B55) and 108 typed actuals for completed months as overrides; typed zeros and carry-forward forecasts are skipped.
- Workbook import creates placeholder cash accounts that a live Monzo sync duplicates; the Accounts page warns until they are archived. Reconciliation only compares the workbook's own accounts.
- Tested against a local mock (OAuth, one-shot refresh, newest-first transactions, 240 transactions in one day to force window splitting) plus a browser end-to-end run. Not run against the real Monzo API.
- Known limits: no time budget on a very large first import (a multi-year history inside the function's time limit is untested); a failed account keeps the connection cursor back so the next run retries from the old point.

## Phase 6 notes
- **Screens:** Income & Tax (one sacrifice-aware calculation, D1), Pensions (editable contributions, employer % of base salary, D8), Student Loans (ledger balances, 12-month implied APR per loan, balance-weighted rate with a one-click "use the ledger rate", Hope and Vanessa schedules, five payoff scenarios, CSV import), Wealth Model (30-year projection, what-ifs, saved scenarios compared against the current projection, replacing the workbook's pasted baseline, D11), FX (GBPUSD forward tool with the live spot as default, D5), Settings (assumptions with dated history, planned asset sales, read-only allowed list).
- **Shared logic:** `loanPlan` builds the loan schedules used by both Student Loans and the wealth model, so the two cannot disagree; `model.ts` turns database rows into model inputs. Both are tested, `loanPlan` against the workbook's 48 months and 10,405.24 interest.
- **Schedules start next month**, not the workbook's hard-coded June 2026, and the "May lump" is aligned to May whatever the start month (`firstLumpMonth`). The scenario formulas take the same first-lump month. Results therefore differ from the workbook's cached schedule from the moment the date moves on; the library tests pin the workbook values with a June start.
- **Wealth model defaults:** uniform formula (D3), asset sales removed at sale-month value (D4), sale proceeds routed by the single `asset_sale_scenario` assumption (the per-sale allocation column is not used). Savings, spending and planned investments come from the budget plan; with the D14 correction annual net savings is 29,501.14 rather than the workbook's 29,633.14, and the wealth model starts from live accounts (including any Monzo and Trading 212 accounts), so its numbers will not equal the workbook's cached rows; the library tests assert that parity (years 1-14 exactly, 15-30 under the legacy flag).
- **New finding D14** (TV Licence plan cell hard-coded to 0); workbook import and reconciliation now include income, pensions, loans, the full UAS ledger (balances 64,936.19 and 66,708.86 USD) and planned investments (20,119.04).
- **Not built, by design:** the workbook's FX-aware Hope view (the GBPUSD tool covers the conversion question); editing planned investments and the income growth block (replaced by the wealth model and scenarios).
- **Needs from you:** a real UAS Connect CSV export (or its header row) to confirm the import mapping; Vanessa's provider, retirement age and employer pension % (still the workbook's placeholders).

## Statement uploads and Wise (after phase 6)
- **Built:** a Statements page for credit cards, Wise and any other CSV-fed account. Parser (`src/lib/statement-csv.ts`) with heading-row detection, mapping suggestion, four date formats, signed or separate debit/credit columns, purchase-sign flip, per-line errors, and stable external ids so overlapping statements never duplicate. Mappings are saved per source; imports are logged with a file hash. Tables: `statement_sources`, `statement_imports` (RLS, audited); transactions land in `transactions` with source `statement`. Rules categorise new rows on import; existing rows are never touched.
- **Not built, and why (Wise API):** you asked to try the API for Wise transactions. Wise's docs (docs.wise.com, read 2026-11-28) say: retrieving balance statements through the API is not supported with personal API tokens except for accounts in the US, Canada, Australia, New Zealand, Singapore and Malaysia; personal tokens are for *business* accounts and limited to quotes, recipients, transfers and transfer tracking; every one-time-token challenge endpoint lists only the partner-style user token. Statements for UK/EEA profiles are protected by strong customer authentication (a 403 with a one-time token, then a PIN, face scan or SMS challenge, about every 90 days). Nothing documented lets a personal token clear that, so building it would be unverifiable code against endpoints the docs say reject your token. The route the docs point to is a Wise partner integration, or downloading the statement in the Wise app/site.
- **Open question for you:** is your Wise account personal or business? If business, a personal token might read balances (not documented for that token type either, so unverified). Say so and I will build a balances-only connection with the same read-only guard as Trading 212 and verify it with a real token.
- Credit-card double counting: repayments must be marked as transfers by rule (the Statements page says so).
- Known limits: CSV only; the card's balance is whatever you enter (or none); a statement that splits one day's identical transactions across two files can count one as new once; no automatic detection of card repayments.

## Workbook migration completeness and loan statement upload
- **Everything in the workbook that drives the app is now imported:** accounts and balances, FX, budget plan and typed monthly actuals (completed months), income sources, pensions, both UAS loans with all 485 ledger lines, GBPUSD inputs and zero rates, planned asset sales, planned investments, and the pasted baseline net-worth row (as the saved scenario "Workbook baseline (pasted)"). Not imported by design: the wedding tabs (out of scope), the dead assumptions, the carry-forward forecast cells, and the typed zeros (they would only mask real transactions).
- **Reconciliation** now also checks the loan ledger balances (64,936.19 and 66,708.86 USD), planned investments (20,119.04), the budget plan totals and the baseline scenario.
- **Loan statement upload:** multi-file, per-loan saved mapping, heading-row and column detection, date formats, per-column sign flips and a "negate when the description contains" rule for unsigned statements, per-line errors, new vs already-stored counts, import log, and a check of the ledger balance against the balance the statement shows.
- **Ledger correctness fix:** identical lines on one day used to collapse under the old unique key (silently understating a balance). Lines are now numbered by `occurrence`; the real 485-line ledger re-uploaded as a statement is recognised as entirely already stored.
- **Not possible without more information:** payments cannot be split into principal and interest from a single amount, so a statement needs those columns. I have not seen a raw UAS Connect export; the mapping is detected from headings and checked in a preview.

## Loan history script
- `scripts/extract_loan_history.py` + `scripts/import_loan_history.ts`: workbook-agnostic loader for the UAS loans and ledger with a built-in reconciliation against the workbook's own stated balances (refuses to write on a mismatch), dry-run mode, incremental and idempotent writes, and an import-log entry per file and loan. Shared pure helpers in `src/lib/loan-ledger.ts` (tested), also used by the in-app statement upload so there is one definition of "the same ledger line".
- Verified on a freshly reset database: the old workbook (466 lines) then v2 (+19) reconcile to the cent at each snapshot date; a copy with one line altered by $1.00 was refused and wrote nothing. The old workbook is a strict subset of v2, so the data it holds was already in the database through the v2 import.

## Workbook import as SQL
- `scripts/generate_workbook_sql.py` turns the workbook extract into one SQL file for the Supabase SQL editor (no secret key needed). It loads the same data as `import_workbook.ts` in a single all-or-nothing `do` block, is idempotent, and ends with checks (both loan balances, 485 ledger lines, budget plan totals, planned investments, net worth 257,676.88) that raise an error and roll everything back on any mismatch.
- Verified on a freshly reset local database as the plain `postgres` role: loads, reconciles, passes the 7 app-level reconciliation checks, re-runs without change; a copy with one altered number failed and left every table empty; with no household it stops with an instruction.
- Not verified: the hosted SQL editor itself. It should run as a role that bypasses row-level security; if it does not, the error is a row-level-security violation and the script version (secret key) is the fallback.

## Student loans page: tabs and what-if analysis
- The page is now tabbed (Overview, Ledger, Monthly summary, Repayment schedule, What-if, Upload statements), with the tab in the URL.
- The loan model gained `extraPayments` (a one-off in any schedule month, pro rata or to one loan; interest is charged on the balance after it, like the May lump) and `paymentSteps` (monthly payment from a month on, 0 = pause). Without them the schedules are identical to before: the workbook's 48 months and 10,405.24 interest still pass.
- What-if logic is a pure, tested module (`src/lib/loan-whatif.ts`): month arithmetic, plain-English validation, scenario summary, combined-balance series and the impact grid. Saved what-ifs live in the existing `scenarios` table tagged `type: student_loan` and are filtered out of the Wealth page.
- Example (balances and settings as imported, plan starting Dec 2026): today's plan clears Hope's loans in Aug 2030 with 17,384.85 interest across both loans. A one-off in June 2027 of 5,000 saves 1,181.89 and 3 months; 10,000 saves 1,944.94 and 3 months; 20,000 saves 4,118.93 and 9 months.
- Limits: Vanessa's loan can only be changed through her monthly payment; the model has no variable interest rate or FX path (a single USD rate what-if); results are projections from today's ledger.

## Correction: Vanessa's repayment start (D15)
- The earlier port kept the workbook's rule that Vanessa pays only after Hope is cleared. That is wrong for this household: her start is a date still to be decided, after which she pays whatever Hope is doing. The model now takes a start month (`vanessa_loan_start` assumption, Settings control, what-if lever); undecided means no payments are assumed and her interest accrues. Her schedule no longer changes when Hope's loans clear sooner or later.
- Consequence to be aware of: with no start date the wealth model's liabilities include Vanessa's loan growing at 5% a year for the whole horizon, which lowers long-range net worth until a date is set.
- The workbook-pinned Vanessa figures (interest 12,090.84, 144 paying months) are still reproduced in tests, using the workbook's old rule explicitly.
- The earlier example figures for "both loans" interest saved by a one-off payment included Vanessa's start moving with Hope's payoff, so they are superseded: a one-off now affects only Hope's loans (interest saved in June 2027: £815.21 for £5,000, £1,578.26 for £10,000, £3,041.89 for £20,000).
