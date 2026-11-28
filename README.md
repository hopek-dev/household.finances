# Household Finances

Private React + Supabase app for two users (Hope and Vanessa) replacing the 18-tab Excel workbook. Base currency GBP, UK tax year, UK English.

Status: **Phase 3** (accounts, FX, dashboard, workbook import and reconciliation; phases 1-2 are the scaffold, schema and finance library). See [docs/plan.md](docs/plan.md) for the phases and [docs/workbook-logic.md](docs/workbook-logic.md) for every calculation being ported.

## Setup

Requirements: Node 22+, Docker, [Supabase CLI](https://supabase.com/docs/guides/cli).

```bash
npm ci
supabase start                       # local stack; ports are 58xxx so it can sit beside other Supabase projects
cp .env.example .env.local           # then paste the publishable key: supabase status -o env | grep PUBLISHABLE_KEY
npm run dev
```

### Create the two users and seed reference data

Signups are disabled in Supabase Auth; only users created here can sign in with a magic link. Run once (and again whenever you change the emails):

```bash
SUPABASE_URL=http://127.0.0.1:58321 \
SUPABASE_SERVICE_ROLE_KEY=<supabase status -o env | grep SERVICE_ROLE_KEY> \
HOPE_EMAIL=you@example.com VANESSA_EMAIL=them@example.com \
node scripts/bootstrap.ts
```

The service-role key never goes in `.env.local` or the browser bundle. Local magic-link emails appear in Mailpit at http://127.0.0.1:58324.

For a hosted project: create it in the Supabase dashboard, `supabase link --project-ref <ref>`, `supabase db push`, then run the bootstrap script with the hosted URL and key. In Auth settings, turn **off** "Allow new users to sign up" and set the site URL and redirect URLs.

### Commands

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm test` | Vitest unit tests (finance maths in `src/lib/finance`) |
| `npm run e2e` | Playwright: signed-out smoke tests; add `E2E_LOCAL_STACK=1` and `LOCAL_SUPABASE_PUBLISHABLE_KEY` for the signed-in specs (below) |
| `npm run reconcile` | Compares the database with the workbook's cached results (below) |
| `npm run typecheck` / `npm run lint` | Strict TypeScript / ESLint |
| `supabase test db` | pgTAP: RLS isolation, anon lock-out, audit trigger |
| `npm run db:types` | Regenerate `src/types/database.ts` after a migration (CI fails if stale) |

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

## Security model

- Every table has `household_id` and RLS (`is_member(household_id)`); a migration guard fails if any public table lacks RLS. `anon` has no privileges.
- `audit_log`, `sync_runs`, `households` and `household_members` are read-only to clients; they are written by triggers or Edge Functions using the service role.
- Third-party secrets (Trading 212, Monzo) will live encrypted in Supabase Vault and be read only by Edge Functions (phases 4-5). Nothing secret is ever prefixed `VITE_`.
- `.env.example` only; real env files are git-ignored.

## Money

Stored as `numeric(18,4)` with a currency column; FX rates `numeric(18,8)`. Arithmetic uses `decimal.js` (`src/lib/money.ts`). Supabase's JS client returns `numeric` as JS numbers, so convert with `money()` immediately on read and never sum raw values.
