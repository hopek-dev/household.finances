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

1. Scaffold, Supabase, auth, schema + RLS + seed, CI. **Done, awaiting review.**
2. Finance library ported with unit tests against workbook values.
3. Accounts, manual balances, FX, dashboard, workbook import and reconciliation.
4. Trading 212 (multi-account) and Investments screen.
5. Monzo (multi-user, multi-account), transactions, rules, budget actuals.
6. Pensions, wealth model, tax, student loans, loan CSV import, GBPUSD tool.
7. Polish: responsive, loading/error/empty states, accessibility, export.

## Known Phase 1 limitations
- Child tables carry their own `household_id`; RLS checks that column, and foreign keys do not also force the parent to be in the same household. Acceptable for two trusted users; revisit with composite FKs if the app ever opens up.
- `connections` (T212/Monzo, Vault secret ids) and `positions` are added in phases 4-5, with the Vault design reviewed first.
- `supabase db lint` and the CI `database` job have not run on GitHub yet; the same commands pass locally.
