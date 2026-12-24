# Household Finances

Private React + Supabase app for two users (Hope and Vanessa) replacing the 18-tab Excel workbook. Base currency GBP, UK tax year, UK English.

Status: **Phase 6** (income and tax, pensions, student loans, wealth model, GBPUSD tool and settings; earlier phases are the scaffold, schema, finance library, accounts, FX, dashboard, workbook import, Trading 212, Monzo and the budget). See [docs/plan.md](docs/plan.md) for the phases and [docs/workbook-logic.md](docs/workbook-logic.md) for every calculation being ported.

## Setup

Requirements: Node 22+, Docker, [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm ci
supabase start                       # local stack; ports are 58xxx so it can sit beside other Supabase projects
cp .env.example .env.local           # then paste the publishable key: supabase status -o env | grep PUBLISHABLE_KEY
npm run dev
```

### Who can sign in: the `allowed_emails` table

Sign-ups are on in Supabase Auth, but a trigger on `auth.users` refuses any email that is not in `public.allowed_emails`: no account is created and no email is sent for anyone else. People sign in with email and password. The first time, or if the password is forgotten, use **Email me a sign-in link instead**, then set a password under **Settings > Sign-in access** (12 characters or more). Keep **Confirm email** on in Supabase, so nobody can claim an allowed address without its inbox.

**On a phone:** open the site in the browser, choose **Add to Home Screen**, open it from the icon and sign in with the password there (the home screen app keeps its own sign-in, which an emailed link cannot reach).

When an allowed person first signs in with an emailed link they are added to the household as the member named in their row. The first row you add also creates and seeds the household.

Locally, `supabase/seed.sql` allows `hope@example.test` and `vanessa@example.test` on every `supabase db reset`; their links arrive in Mailpit at http://127.0.0.1:58324.

To allow someone (SQL editor or Table editor in the Supabase dashboard; no secret key needed):

```sql
insert into public.allowed_emails (email, display_name) values ('you@example.com', 'Hope');   -- or 'Vanessa'
```

Emails are matched exactly, case-insensitively (so `you+tag@example.com` is a different address). Deleting a row revokes that person's household access straight away; delete their user under Auth > Users too if you want the login gone. The app shows the list read-only; it cannot edit it.

For a hosted project: create it in the dashboard, `supabase link --project-ref <ref>`, `supabase db push`, then in Auth settings turn **on** "Allow new users to sign up" (the table is the gate), set the site URL and redirect URLs, and insert your allowed emails.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm test` | Vitest unit tests (finance maths in `src/lib/finance`) |
| `npm run e2e` | Playwright: signed-out smoke tests; add `E2E_LOCAL_STACK=1` and `LOCAL_SUPABASE_PUBLISHABLE_KEY` for the signed-in specs (below) |
| `npm run reconcile` | Compares the database with the workbook's cached results (below) |
| `npm run typecheck` / `npm run lint` | Strict TypeScript / ESLint |
| `supabase test db` | pgTAP: RLS isolation, anon lock-out, audit trigger |
| `npm run db:types` | Regenerate `src/types/database.ts` after a migration (CI fails if stale). Pins Supabase CLI 3.4.0 via npx; a global CLI older than 3.x rejects this repo's `config.toml` (`local_smtp`) |

### Import and reconcile with the workbook

The workbook is personal data: keep it in `reference/` (git-ignored, as is the extract). Needs Python with `openpyxl` for the first step only.

```bash
python scripts/extract_workbook.py reference/household-finances-v2.xlsx reference/workbook-extract.json
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import_workbook.ts reference/workbook-extract.json 2026-11-26
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run reconcile
```

The last argument is the date to stamp the imported balances with (default: today). The import is idempotent. It loads accounts, FX rates, balances, the budget plan and the typed monthly actuals for completed months (as overrides); plus income, pensions, the UAS loans with their 485-row ledger, the GBPUSD inputs, planned asset sales and planned investments. `npm run reconcile` recomputes net worth, assets, liabilities, investable, illiquid and the by-owner split with the app's own finance library and fails if any differs from the workbook by more than 1p. The by-owner check expects the CFD account (£740) under Joint (see D9 in the workbook notes).

### Signed-in end-to-end tests

They need the local stack running with the workbook imported (above), and no secrets beyond the local publishable key:

```bash
E2E_LOCAL_STACK=1 LOCAL_SUPABASE_PUBLISHABLE_KEY=<supabase status -o env | grep PUBLISHABLE_KEY> npm run e2e
```

They use their own dev server on port 5174 pointed at the local stack, so a dev server on 5173 (for example one using a hosted project) is left alone. Sign-in reads the magic link from Mailpit.

### Student loans page

The page has clickable tabs (the tab is kept in the address, e.g. `/student-loans?tab=whatif`, so you can link to it or refresh):

- **Overview:** balances, payoff date, interest, the ledger rate against the model's rate, the balance chart and the workbook's five payoff options.
- **Ledger, Monthly summary, Repayment schedule:** table views of the loan cash flows. The ledger shows every line with a running balance (filter by loan, year or text; download CSV); the monthly summary is the workbook's Loan Actuals roll-forward with implied APR; the schedule is the projected month-by-month plan for Hope's two loans and for Vanessa's.
- **What-if:** try changes without touching your real figures. One-off payments (any month, to both loans or one), changes to the monthly payment from a month on (0 pauses payments), a different monthly payment, May lump, interest rate, Vanessa's payment, or USD rate. Vanessa's start date can be tried too (see below). Quick scenarios cover a £5,000 one-off next June, £500 more a month, a double May lump and a three-month pause. The result compares today's plan with the what-if (cleared date, interest, total paid, both loans) with a chart, and a grid shows what a one-off of £1,000 to £20,000 saves at different timings. Scenarios can be saved, loaded and compared; they are kept apart from the net-worth scenarios on the Wealth page.
- **Upload statements:** see below.

**Editing FX.** On the FX page every stored rate and its date can be typed over (including the rates in force). In the GBPUSD tool the spot, each month's forward rate, the zero rates and their quote date are editable; hand-set spot and forwards have a button to go back to the calculated figure.

**Editing lump sums.** On the Repayment schedule tab (Hope), type an amount in any month's lump sum and save it. In May it replaces the usual lump (0 skips it); in any other month it adds one. Reset puts the usual amount back, and "Only months with a lump sum" narrows the table. These are saved (the `hope_lump_overrides` assumption, no migration needed) and feed the overview, what-if and wealth model; months already past are ignored. The payoff-options table still uses the usual May lump.

**Loan numbers.** Each loan carries the servicer's loan number (stored in `loans.loan_number`; Loan 1 is 360021747374, Loan 2 is 360021592791) and every selector, table and heading shows it next to "Loan 1" / "Loan 2". A statement whose loan column holds the number is matched to the right loan. The workbook importers set them; on a hosted project that was imported before this change, run `update loans set loan_number = '360021747374' where name = 'UAS Loan 1';` and the same for Loan 2.

**Negative numbers** are shown in red and in brackets everywhere, e.g. `(£1,234.50)`, via one component (`src/components/ui/money.tsx`) over the formatters in `src/lib/money.ts`.

**Vanessa's repayments** start on a date you decide, not when Hope's loans clear. Set it in **Settings > Vanessa's loan repayments** (a month); from then her payments are triggered whatever Hope is doing. Until a start date is set, no payments are assumed and her interest is added to her balance at 5% a year, so her loan (and the wealth model's liabilities) grows. Choose "Not decided yet" to clear it again. The What-if tab can try another start date, or none, without saving it. (Its extra levers sit under "More options"; the one-off savings grid and saved scenarios are collapsed until you open them.)

**Pensions.** "Add pension" creates the account, today's value and its contribution settings in one step. To change a pot's value, record a new balance on the Accounts page. To remove a pension from the list, Archive its account on the Accounts page.

**Your month.** On the Budget page, "My month" sets the day your month starts (26 means November is 26 October to 25 November), for this month only, this month onwards, any month onwards, or a range of months (the rule saved last wins); a single month's start can also be moved. Column headings and the year picker show the resulting dates. The month in progress is marked incomplete and shows what has happened so far against its forecast.

**Hiding forecasts.** Untick "Show forecasts" on the Budget page to drop future months, the outlook figures and the forecast assumptions; the choice is remembered in that browser.

**Editing the budget.** Click a category's monthly or yearly budget to change it (a year using a carried-forward budget gets its own copy). Black figures are automatic and blue ones typed by hand. "Disposable income" is income less all spending.

**Refresh from transactions.** After loading transactions, this button runs the approved category rules over the uncategorised ones, reads everything again and reports what reached the budget. It does not fetch from Monzo; use Sync on the Transactions page for that. Typed (blue) figures are never overwritten.

**Monzo details.** The sync stores each shop's name, category and emoji (one extra read per new shop, up to 100 a run), the note typed in Monzo and Monzo's category; rules and search match the shop name. Needs migration `20260101000012_monzo_details.sql`. A manual sync also lists the names (not values) of the fields Monzo sends.

**Suggested rules.** The Transactions page proposes a category for every uncategorised payee (from your earlier choices, a list of common UK payees, then Monzo's category). Check them and press "Create rules and categorise". "Add standard UK payee rules" covers common payees in advance.

**Manual overrides** are off until you tick "Allow manual overrides" on the Budget page: actuals then come only from transactions, and typed actuals, typed forecasts and typed-over linked lines are kept but ignored. Plain budget amounts stay editable.

**Categories.** "Manage categories" on the Budget page adds, renames, moves between sections, removes and restores them. Removing asks where its transactions and rules should go; budget amounts are kept for a restore. Salary, bonus, Student Loan Repayment and Mortgage keep their names because other pages find them by name.

**Savings and capital** (needs migration `20260101000013_savings_capital.sql`). Categories in these two sections are money set aside, not spending: investments are net (paid in less taken out), then capital purchases such as a deposit. The Budget page shows disposable income, less these, as cash left over. Money borrowed (a mortgage advance) and moves between your own bank accounts stay as transfers. The Wealth model can optionally take its planned investments from the savings budget.

**Student loan repayments** on the Budget come from the loan ledger's payment lines (converted at the dollar rate in force on each date), not from bank transactions, so upload loan statements to bring them up to date.

**History starts 2026.** Bank and card transactions dated before 1 January 2026 are not shown, counted or imported from Monzo (anything already stored is kept). The loan ledger keeps its full history.

**What it is invested in.** The Investments tab looks inside each holding (equities, real estate, bonds, cash). The ICG pension starts from the HL Growth Fund's published split other pensions, including the BofA/WTW one, are "Not classified" until you type their split. Press Edit on a holding to type its own.

**Budget year.** January to December. A year with no budget of its own carries the latest earlier one forward. The workbook's records start in May 2026, so January to April 2026 show "No data". The Wealth model still takes planned investments as the twelve months from May.

**Budget.** Finished months show actuals, taken automatically from categorised transactions (other currencies at today's rate); the rest of the year is a forecast, shaded and in italics. Forecasts come from the budget or recent actuals, with an income and a spending percentage change; bonuses fall in their pay month. Click any cell to type over it (an actual for a finished month, otherwise a forecast), and Reset to go back to the automatic figure. A typed actual, including those from the workbook import, takes the place of transactions for that month until reset.

**Tax years.** The Income & Tax page lists each tax year's thresholds and rates, lets you change them and adds a year by copying the one before. Nothing is fetched automatically; the page warns when the current tax year has no figures.

**Linked budget lines.** Salary and bonus budgets are take-home pay from Income & Tax; Student Loan Repayment is Hope's monthly payment plus the lumps (and Vanessa's payments once she has a start date). They show in black; type over one to override it (blue) and Reset to relink. The mortgage payment used by the Wealth model is the budget's Mortgage line.

**Editing and deleting accounts.** Accounts are grouped (cash, investments, pensions, property, liabilities) with a subtotal each; press Edit on one to change its name, owner, type or provider, or to archive or delete it. Delete asks first and says what goes with the account (balances, transactions, pension settings, planned sale, statements); Archive hides it and keeps everything. Mortgage and the student loan accounts cannot be deleted.

**Providers.** Chosen from a dropdown; manage the list (add, rename everywhere, remove unused) at the foot of the Accounts page.

**Accounts.** Name, owner, type and provider are editable on the Accounts page (Mortgage and the two student loan accounts keep their name and type). Trading 212 and Monzo accounts are valued only from their connections: typed or imported balances for them are ignored.

**Entered once.** Hope's student loan balance comes from the loan ledger everywhere (upload statements to change it); Vanessa's from her Accounts balance. A planned asset sale is worth its account's current value: tick it in Settings. Pension values are the Accounts balances.

### Student loan statements (CSV upload)

Student loans > Upload loan statements takes one or several CSV files at once.

- The ledger needs **separate principal, interest and fees** amounts per line, as in the workbook's Loan Transactions tab. A payment is often split between interest and principal (in your ledger: both in 68 of 83 payments, interest only in 9, principal only in 6), so it cannot be worked out from a single amount column and is never guessed.
- Pick the loan for each file (or map a loan column, as the workbook's `LoanID` column does). The heading row, columns and date format are detected, shown for you to check, and saved per loan for next month.
- Repayments must end up negative and disbursements, interest and fees positive. If the statement shows them unsigned, use "Flip" on a column, or "negate every line whose description contains" (for example `payment, reversal`).
- The preview says how many lines are new and how many are already stored. Statements may overlap. Two genuinely identical lines on one day (same description and amounts) are both kept; the same line seen again in an overlapping file is skipped. The exact same file twice is flagged.
- If the statement shows a balance, enter it: the app prints the ledger balance at the statement's end date and says whether they match. A mismatch usually means a missing line or a wrong sign, so check before relying on the loan figures.
- Unsupported: statements with only a single amount column, and PDFs. If your UAS Connect download looks different from the above, send me its header row and I will adapt the mapping.

### Loan history from a workbook

`scripts/import_loan_history.ts` loads the UAS loans and their whole ledger from any version of the household workbook (it needs the `Loan Transactions` and `Loan Actuals` tabs). It is for the history; for new monthly statements use the upload above.

```bash
python scripts/extract_loan_history.py "C:\Users\hopet\OneDrive\Documents\Budgeting\Haughton-Tettey_household_finances.xlsx" reference/loan-history.json
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import_loan_history.ts reference/loan-history.json --dry-run   # report only
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import_loan_history.ts reference/loan-history.json             # write
```

- It creates the two loans if they are missing (and refuses if a loan of that name exists with a different open date or opening balance), then adds only the ledger lines not already stored, so re-running, overlapping files and older or newer workbooks are all safe.
- **It checks itself:** after adding the lines it computes each loan's balance at the workbook's own snapshot date and compares it with the balance the workbook states. If they differ it writes nothing and exits with an error (`--force` overrides). Stored lines that are not in the file (later statements) are kept and reported.
- Each file is logged once per loan in the import history, with the balances it was checked against.
- Findings for your two workbooks: `Haughton-Tettey_household_finances.xlsx` (466 lines, 25 Aug 2021 to 31 Jul 2026, snapshot $66,396.88 and $68,219.48) is wholly contained in `household-finances-v2.xlsx` (485 lines to 30 Sep 2026, snapshot $64,936.19 and $66,708.86). Importing the older file and then v2 gives 466 + 19 lines and both snapshots reconcile to the cent; the main workbook import loads the same 485.

### Credit card and Wise statements (CSV upload)

Statements page: add each card or Wise balance once (a card is tracked as a liability, the amount owed; Wise keeps one balance per currency, so add one entry per currency), then upload as many CSV files as you like in one go.

- Each file picks its card from its file name when it contains the card's name, otherwise choose it. The heading row is found automatically (cards often put notes above it); the column mapping is suggested from the headings and saved per card after the first import, so later months need only a glance.
- Check the preview: spending should be negative and money in positive. Tick "Purchases are shown as positive numbers" if the card lists them that way.
- You can give the balance owed at the statement end; it is recorded as the card's balance on that date.
- Statements may overlap. Every transaction gets a stable id (the file's own id column when it has one, such as Wise's, otherwise date, amount, description and an occurrence number), so anything already stored is skipped, and uploading the same file twice is flagged.
- Card purchases go through your Transactions rules like any other. **Mark the repayment as a transfer** (on the card statement and on the bank side) or the same money is counted twice in the budget.
- Dates accepted: `DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD` and `05 Nov 2026`; amounts such as `1,234.50`, `£12.30`, `(12.30)`. Anything else is reported by line number, never guessed. PDF statements are not supported (they need a PDF-reading library outside the approved stack and a parser per bank).
- Wise: download a statement from Wise as CSV and upload it here. There is no Wise API connection: Wise's own documentation says personal API tokens cannot retrieve balance statements for UK accounts and no personal token is documented as able to clear the strong-customer-authentication challenge that statements need. See `docs/plan.md`.

### Connect Trading 212 and Monzo (one command)

Put the values in `.env.local` (names in `.env.example`), then:

```powershell
npx supabase@3.4.0 login     # once, opens your browser
npm run connect
```

**Several accounts:** add one `T212_<NAME>_API_KEY` / `_API_SECRET` pair per Trading 212 account (`HOPE_ISA`, `HOPE_INVEST`, `VANESSA_ISA`...) and one `MONZO_<NAME>_CLIENT_ID` / `_CLIENT_SECRET` per Monzo login (`HOPE`, `VANESSA`, `HOPE_BUSINESS`...); each Monzo login gets its own Connect button. It reads everything from `.env.local` / `.env` without prompting, sends the function secrets, deploys the three functions, stores the Trading 212 keys in Vault, schedules the six-hourly syncs and runs a first sync. Anything not filled in is skipped. Re-run it after changing a value. For Monzo, register the redirect URL it prints on your confidential client, then press **Connect** on **Transactions > Monzo** and approve in the Monzo app.

### Exchange rates

Rates for every currency you hold come from [Frankfurter](https://frankfurter.dev) (free, no key; a blend of official
reference rates, so not any one bank's rate). Run `supabase/migrations/20260101000016_fx_feed.sql` once, then
`npm run connect`. Rates update every six hours and on **FX > Update now**. The newest rate is the one in force; a rate
typed or imported for a day is never replaced for that day. The GBP to USD forwards tool is not fed by this.

### Student loans through Lunch Flow

If the loan servicer is connected in Lunch Flow, match each loan to its Lunch Flow account once (**Student Loans > Overview > Check against the servicer**).
After running `supabase/migrations/20260101000019_loan_feed_lines.sql` and `npm run connect`, every sync adds the feed's
interest accruals and payments to the loan ledger, **only lines dated after the ledger's latest line**, so nothing
uploaded earlier is repeated. The balance the servicer reports is shown beside the ledger's, with the difference.
When every loan is matched the **Upload statements** tab is hidden.

A payment arrives as one amount with no split, and the servicer's balance (the total owed, growing daily with interest) cannot
show one. The sync checks the earlier payments in the ledger: when they were all paid interest first (at least three, 90%),
new payments are split the same way and added plainly; otherwise they are marked "split estimated". Balances are unaffected either way. The feed is used as Lunch Flow reports it. Its lines for the two UAS loans were
seen to repeat each other (same dates and amounts on both accounts), so keep an eye on the difference shown against the
servicer's balance.

### Budget groups and the savings rates

Budget categories sit in income, required, discretionary, **cash savings**, **investments** or capital. Run `supabase/migrations/20260101000017_investments_group.sql`, then (as a separate run) `20260101000018_move_investments.sql`, which moves the category named Investments out of cash savings; move any others in **Budget > Settings**. **Savings are whatever is left of income** after spending, investments and capital purchases, in any period: money moved into a savings account is part of it, not taken off it. The Budget overview shows the savings rate, the investment rate, both together, and the two effective rates, which add pension contributions (yours and your employers') to the saving and to pay.

### Frozen budget years

The pay, bonus and student loan repayment lines of a budget are worked out from Income & Tax and the loan settings. **Freeze** a year (Budget, top of the page) to keep those lines, month by month, exactly as they are: later changes to pay or loan settings then leave that year alone. Freezing also saves the budget the year was carrying forward as its own, so editing an earlier year never changes it. A year that has ended is frozen the first time it is opened. **Update from settings** refreezes it with today's figures; **Follow settings again** undoes it. Typing over any line, in any year, works whether or not it is frozen.

### Income, pay changes and the UK tax year

**Income & Tax** shows one UK tax year (April to March, chosen at the top). Each person has starting pay, the month the
bonus is paid, and any number of **pay changes**, each from the first month paid at the new figures. Everything that uses
pay reads these: the budget's salary and bonus lines (by calendar month), pension contributions set as a percentage of
salary (the salary in force today) and the wealth projection (later years move by the difference the change makes).

Rates are not fetched: add each new tax year on **Tax year rates**. Until then the previous year's rates are used, and
Income & Tax, Budget and Wealth Model say so.

Tax is worked out on each tax year's actual totals; a month's share of the deductions follows the salary in force that
month, so months add up to the year. Real payslips can differ month to month (PAYE codes, pro-rata part months, NI by
pay period).

### Auto-categorise

**Transactions > Auto-categorise** proposes a category for each uncategorised transaction since January 2026: from your
saved rules first, then from how the same payee was categorised before (at least four in five agreeing, money in and
money out judged separately). Untick anything wrong, then apply. Categorised transactions are never changed.

### Amex, Wise and other accounts (Lunch Flow)

Cards without a usable API of their own sync through [Lunch Flow](https://www.lunchflow.app), a paid service that reads
them by open banking. It handles your card data, so read its terms first.

1. In Lunch Flow, connect the card provider, add a **REST API** destination and switch on only these cards under
   **Account Access**.
2. Put its key in `.env.local` as `LUNCHFLOW_API_KEY` (never with a `VITE_` prefix).
3. Run `supabase/migrations/20260101000014_card_feeds.sql` in the Supabase SQL editor, then `npm run connect`.
4. In the app: **Transactions > Cards > Sync cards now**, then give each card an account and an owner and press **Save**.

After that the cards sync every six hours (Lunch Flow itself refreshes daily).

- A card is kept as what you owe; a **cash** account, such as Wise, as what you hold. Choose which when you link it.
- Only posted transactions are imported; pending ones arrive once they post.
- Categorisation rules apply as for Monzo. "Payment received - thank you" on a card is marked as a transfer.
- A linked account's balance (the amount owed) comes only from Lunch Flow.
- History reaches back about three months. For earlier months, upload CSVs on **Statements** against the same account
  and check that spending previews as negative. Lines the sync already holds are skipped (same amount, and the same date
  or a date within three days with matching wording), and the sync likewise skips lines already uploaded.
- UK bank access expires every 90 days: renew it in Lunch Flow. The API gives no expiry date, so the app cannot warn
  beforehand; it shows a warning when Lunch Flow stops reporting a card as active or a sync fails.
- The app only ever sends GET requests to Lunch Flow. The key is one login's key, so the sync refuses to run if the
  project holds more than one household.

### Deploying the web app to Vercel

Set **only** `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in Vercel's environment variables (framework Vite; `vercel.json` handles page refreshes). The other secrets belong to Supabase, not Vercel. Then add the Vercel address to Supabase > Authentication > URL configuration, set `APP_URL` to it in `.env.local` and run `npm run connect` again.

### Connect Trading 212

Trading 212 keys are read-only here: the client can only `GET` two endpoints (account summary, positions) and has no code path for orders. Create the key in the Trading 212 app with read permissions only (account data, portfolio). One key pair per account (Invest or Stocks ISA; CFD is not supported by their API, so keep it manual).

The key is stored from your machine into Supabase Vault and never touches the browser:

```bash
read -rs T212_API_KEY;    export T212_API_KEY        # paste, Enter (hidden)
read -rs T212_API_SECRET; export T212_API_SECRET
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...   node scripts/connect_t212.ts --account "Stocks & Shares ISA - Hope" --label "T212 ISA Hope"   # add --environment demo for a paper key
```

`--account` is an existing account name (the workbook import creates them). Re-running with the same label rotates the key. Then deploy the function and schedule it:

```bash
supabase functions deploy t212-sync
supabase secrets set CRON_SECRET=<long random string>
SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=...   node scripts/configure_sync.ts https://<project-ref>.supabase.co/functions/v1 <same long random string>
```

`pg_cron` then syncs every six hours; the Investments page has a "Sync now" button. Each sync writes a `sync_runs` row and an `audit_log` entry, saves a balance snapshot and replaces the open positions. `verify_jwt` is off for this function (publishable keys are not JWTs); it checks the caller itself, so keep `CRON_SECRET` private.

**Try it without a real key** (what the signed-in e2e test uses):

```bash
cp supabase/functions/.env.example supabase/functions/.env     # then uncomment T212_BASE_URL_OVERRIDE
node scripts/mock_t212.ts &                                    # fake Trading 212 on :58999
supabase functions serve --env-file supabase/functions/.env &
T212_API_KEY=mock-key T212_API_SECRET=mock-secret node scripts/connect_t212.ts --account "Stocks & Shares ISA - Hope" --label "T212 ISA Hope"
```

What I could not verify against the real service: the live API is in beta and I had no key, so the response shapes come from the published docs and the mock follows them. The sync refuses (and records) anything that does not match instead of guessing. If your first real sync fails with "Unexpected Trading 212 response", send me that message.

### Connect Monzo

Monzo's developer API is meant for your own account and a few people you allow, which fits two users. Each person connects their own Monzo from the Transactions page; the connection covers all of that person's accounts (current and joint).

1. At https://developers.monzo.com create an OAuth client. Make it **confidential**: only confidential clients get refresh tokens, so the connection survives past the roughly six-hour access token. (I could not read the client-creation page, so check what the form calls this setting.) Set its redirect URL to `https://<project-ref>.supabase.co/functions/v1/monzo-oauth`.
2. Give the functions their secrets (the client secret never reaches the browser):

   ```bash
   supabase secrets set MONZO_CLIENT_ID=... MONZO_CLIENT_SECRET=...      MONZO_REDIRECT_URI=https://<project-ref>.supabase.co/functions/v1/monzo-oauth APP_URL=https://<your app url> CRON_SECRET=<same as for Trading 212>
   supabase functions deploy monzo-oauth monzo-sync
   ```
3. On **Transactions > Monzo** press **Connect Monzo**, sign in to Monzo, then **approve access in the Monzo app** when it prompts you (until you do, the token has no permissions). Press **Sync Monzo now straight away**: Monzo lets a new connection read the full history only for about five minutes after approval; afterwards it can read the last 90 days.
4. Each Monzo account appears on the Accounts page as `Monzo - <description>` (balance includes pots) and its transactions flow in every six hours via the same schedule as Trading 212.

**Accounts linked from other banks inside the Monzo app** (the "connected accounts" feature): Monzo's developer documentation mentions only the current and joint account types and no endpoint for connected accounts, so this app cannot read them as far as I can tell. Each sync therefore also asks Monzo for all of your accounts without a type filter and reports on the Transactions page anything it returns beyond the two synced types (or that nothing extra came back). Look at that line after your first real sync: if Monzo does hand over more accounts, tell me what it lists and I will sync them. Otherwise use the CSV upload for those accounts.

After the first live sync, archive the workbook's placeholder cash accounts (the Accounts page tells you) or cash is counted twice. Pot transfers: how Monzo shows them in the transaction list is not stated in its docs, so add a rule that marks them as **Transfer (excluded)** once you see what they look like.

**Try it without a real client** (what the signed-in e2e test uses): `node scripts/mock_monzo.ts &`, copy `supabase/functions/.env.example` to `supabase/functions/.env`, uncomment the Monzo block (mock client `mock-client` / `mock-secret`, `APP_URL=http://localhost:5174`), `supabase functions serve --env-file supabase/functions/.env &`, then run `E2E_LOCAL_STACK=1 E2E_MONZO_MOCK=1 ... npm run e2e`.

## Hosted setup checklist (including moving the workbook across)

Do these in order against the hosted project (the one `VITE_SUPABASE_URL` in `.env.local` points at). Steps 1 and 2 are in the Supabase dashboard, the rest from this folder.

1. **Database:** apply `supabase/migrations/*.sql` in filename order. Either paste each missing file into the SQL editor (006 needs the `pg_cron` and `pg_net` extensions; enable them under Database > Extensions if asked), or `npx supabase@3.4.0 link --project-ref <ref>` then `npx supabase@3.4.0 db push --linked` (if you applied some files by hand first, run `migration repair --status applied` for those versions before pushing).
2. **Auth:** Authentication > Sign In / Providers: turn **on** "Allow new users to sign up" (the `allowed_emails` table is the gate). URL Configuration: set the Site URL and add `http://localhost:5173` (and your deployed URL) as redirect URLs.
3. **Allow yourself** (SQL editor): `insert into public.allowed_emails (email, display_name) values ('you@example.com', 'Hope');` This also creates and seeds the household.
4. **Sign in once** in the app so your user exists and is attached to the household.
5. **Move the workbook across** (accounts and balances, FX, the budget plan and its typed monthly actuals, income, pensions, both UAS loans with their full ledger, the GBPUSD inputs, planned asset sales and investments, and the pasted baseline as a saved scenario). Two ways; both check the result against the workbook.

   **Option A: SQL in the Supabase SQL editor (no secret key).** Generate one SQL file, then paste its whole contents into Dashboard > SQL Editor and run it once:

   ```bash
   python scripts/extract_workbook.py "C:\Users\hopet\OneDrive\Documents\Budgeting\household-finances-v2.xlsx" reference/workbook-extract.json
   python scripts/generate_workbook_sql.py reference/workbook-extract.json reference/workbook-import.sql --as-of 2026-11-28
   ```

   The file (about 77 KB, git-ignored because it is your financial data) is a single all-or-nothing block that is safe to run again. It ends with checks against the workbook's own figures (both loan balances, the 485 ledger lines, the budget plan totals, planned investments and net worth) and rolls everything back with a plain explanation if any differ. If the editor says a row violates a row-level security policy, use Option B instead.

   **Option B: the script.** Needs Python with `openpyxl` and the hosted project's secret key (Dashboard > Settings > API Keys; it stays on your machine):

   ```bash
   python scripts/extract_workbook.py reference/household-finances-v2.xlsx reference/workbook-extract.json
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret key>      node scripts/import_workbook.ts reference/workbook-extract.json 2026-11-26
   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<secret key> npm run reconcile
   ```

   The date is the day the balances are as at (use the date of the workbook). The import is safe to re-run. `reconcile` must pass before you trust the numbers: it compares net worth, the by-owner split, the budget plan, the loan balances and planned investments with the workbook's own cached results.
6. **Then** connect Monzo and Trading 212 (sections above), and archive the workbook's placeholder cash and ISA accounts once the live ones sync.

## Security model

- Every table has `household_id` and RLS (`is_member(household_id)`); a migration guard fails if any public table lacks RLS. `anon` has no privileges.
- `audit_log`, `sync_runs`, `households` and `household_members` are read-only to clients; they are written by triggers or Edge Functions using the service role.
- Third-party secrets live encrypted in Supabase Vault. Only service-role code can read them (`get_connection_credentials` is not executable by clients, and the Vault secret ids are hidden from the browser by column grants). Trading 212 and Monzo are wired this way (Monzo's client secret lives in function secrets; its tokens in Vault). Nothing secret is ever prefixed `VITE_`.
- `.env.example` only; real env files are git-ignored.

## Money

Stored as `numeric(18,4)` with a currency column; FX rates `numeric(18,8)`. Arithmetic uses `decimal.js` (`src/lib/money.ts`). Supabase's JS client returns `numeric` as JS numbers, so convert with `money()` immediately on read and never sum raw values.
