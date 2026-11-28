# Household Finances

Private React + Supabase app for two users (Hope and Vanessa) replacing the 18-tab Excel workbook. Base currency GBP, UK tax year, UK English.

Status: **Phase 4** (Trading 212 sync and the Investments screen; earlier phases are the scaffold, schema, finance library, accounts, FX, dashboard and workbook import). See [docs/plan.md](docs/plan.md) for the phases and [docs/workbook-logic.md](docs/workbook-logic.md) for every calculation being ported.

## Setup

Requirements: Node 22+, Docker, [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm ci
supabase start                       # local stack; ports are 58xxx so it can sit beside other Supabase projects
cp .env.example .env.local           # then paste the publishable key: supabase status -o env | grep PUBLISHABLE_KEY
npm run dev
```

### Who can sign in: the `allowed_emails` table

Sign-ups are on in Supabase Auth, but a trigger on `auth.users` refuses any email that is not in `public.allowed_emails`: no account is created and no email is sent for anyone else. When an allowed person first signs in with a magic link they are added to the household as the member named in their row. The first row you add also creates and seeds the household.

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

The last argument is the date to stamp the imported balances with (default: today). The import is idempotent. It loads accounts, FX rates and balances; income, budget, pensions and loans arrive with the phases that use them. `npm run reconcile` recomputes net worth, assets, liabilities, investable, illiquid and the by-owner split with the app's own finance library and fails if any differs from the workbook by more than 1p. The by-owner check expects the CFD account (£740) under Joint (see D9 in the workbook notes).

### Signed-in end-to-end tests

They need the local stack running with the workbook imported (above), and no secrets beyond the local publishable key:

```bash
E2E_LOCAL_STACK=1 LOCAL_SUPABASE_PUBLISHABLE_KEY=<supabase status -o env | grep PUBLISHABLE_KEY> npm run e2e
```

They use their own dev server on port 5174 pointed at the local stack, so a dev server on 5173 (for example one using a hosted project) is left alone. Sign-in reads the magic link from Mailpit.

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

## Security model

- Every table has `household_id` and RLS (`is_member(household_id)`); a migration guard fails if any public table lacks RLS. `anon` has no privileges.
- `audit_log`, `sync_runs`, `households` and `household_members` are read-only to clients; they are written by triggers or Edge Functions using the service role.
- Third-party secrets live encrypted in Supabase Vault. Only service-role code can read them (`get_connection_credentials` is not executable by clients, and the Vault secret ids are hidden from the browser by column grants). Trading 212 is wired this way; Monzo follows in phase 5. Nothing secret is ever prefixed `VITE_`.
- `.env.example` only; real env files are git-ignored.

## Money

Stored as `numeric(18,4)` with a currency column; FX rates `numeric(18,8)`. Arithmetic uses `decimal.js` (`src/lib/money.ts`). Supabase's JS client returns `numeric` as JS numbers, so convert with `money()` immediately on read and never sum raw values.
