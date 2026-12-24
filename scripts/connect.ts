// Connects Trading 212, Monzo and Lunch Flow (cards) to your Supabase project from the settings in .env:  npm run connect
//
// Everything is read from .env.local or .env (both git-ignored; see .env.example): no prompts. It checks the database,
// sends the function secrets, deploys the Edge Functions, stores the Trading 212 keys (Supabase Vault),
// schedules the six-hourly syncs and runs a first Trading 212 sync. Safe to run again after changing a value.
// Running it is the confirmation: the CLI is given --yes, so it changes the hosted project without asking.
// Never give a secret a VITE_ name: those are built into the web app.
//
//   --local   use the local stack (skips deploying and function secrets; run `supabase functions serve` yourself)
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CLI = 'supabase@3.4.0'
const FUNCTIONS = ['t212-sync', 'monzo-oauth', 'monzo-sync', 'lunchflow-sync', 'fx-sync']
const local = process.argv.includes('--local')

// ------------------------------------------------------------------ settings
/** A setting from the environment, else .env.local, else .env. Spaces around "=" and quotes are allowed. */
function setting(name: string): string {
  if (process.env[name]) return process.env[name]!.trim()
  for (const file of ['.env.local', '.env']) {
    const line = existsSync(file) ? new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*(.+)$`, 'm').exec(readFileSync(file, 'utf8')) : null
    if (line) return line[1]!.trim().replace(/^["']|["']$/g, '')
  }
  return ''
}

/** Every setting name in the environment and the env files. */
function settingNames(): string[] {
  const names = new Set(Object.keys(process.env))
  for (const file of ['.env.local', '.env'])
    if (existsSync(file)) for (const m of readFileSync(file, 'utf8').matchAll(/^[ \t]*([A-Z0-9_]+)[ \t]*=/gm)) names.add(m[1]!)
  return [...names].sort()
}

const heading = (text: string) => console.log(`\n— ${text}`)
function stop(message: string): never {
  console.error(`\n${message}`)
  process.exit(1)
}

// ------------------------------------------------------------------ project
function projectUrl(): string {
  const url = process.env.SUPABASE_URL || (local ? 'http://127.0.0.1:58321' : setting('VITE_SUPABASE_URL'))
  if (!url) stop('Add VITE_SUPABASE_URL to .env.local (see .env.example).')
  return url
}

/** Runs the pinned Supabase CLI. Arguments are fixed names and paths, never secrets. */
function supabaseCli(args: string[], quiet = false): boolean {
  const command = ['npx', '--yes', CLI, ...args].join(' ')
  const r = spawnSync(command, { shell: true, stdio: quiet ? 'ignore' : ['ignore', 'inherit', 'inherit'] })
  return r.status === 0
}

/** Sets function secrets through a short-lived file, so they never appear on a command line. */
function setSecrets(ref: string, secrets: Record<string, string>): boolean {
  const dir = mkdtempSync(join(tmpdir(), 'hf-secrets-'))
  const file = join(dir, 'secrets.env')
  try {
    writeFileSync(file, Object.entries(secrets).map(([k, v]) => `${k}=${v}`).join('\n'), { mode: 0o600 })
    return supabaseCli(['secrets', 'set', '--env-file', `"${file}"`, `--remote=${ref}`, '--yes'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

// ------------------------------------------------------------------ checks
const MIGRATIONS = [
  { file: '20260101000006_connections_positions.sql', table: 'positions', column: 'id', needed: true },
  { file: '20260101000008_monzo.sql', table: 'oauth_states', column: '*', needed: true },
  { file: '20260101000009_statements.sql', table: 'statement_imports', column: 'id', needed: false },
  { file: '20260101000010_loan_statements.sql', table: 'loan_imports', column: 'id', needed: false },
  { file: '20260101000011_loan_numbers.sql', table: 'loans', column: 'loan_number', needed: false },
  { file: '20260101000012_monzo_details.sql', table: 'transactions', column: 'merchant_name', needed: true },
  { file: '20260101000014_card_feeds.sql', table: 'card_feeds', column: 'id', needed: Boolean(setting('LUNCHFLOW_API_KEY')) },
  { file: '20260101000015_loan_feed_check.sql', table: 'card_feeds', column: 'loan_id', needed: Boolean(setting('LUNCHFLOW_API_KEY')) },
  { file: '20260101000019_loan_feed_lines.sql', table: 'loan_transactions', column: 'external_id', needed: false },
]

async function checkDatabase(db: SupabaseClient) {
  const { error } = await db.from('households').select('id').limit(1)
  if (error) stop(`Could not read the database: ${error.message}. Check you pasted the service_role (secret) key for this project.`)
  const missing: typeof MIGRATIONS = []
  for (const m of MIGRATIONS) {
    const r = await db.from(m.table).select(m.column).limit(1)
    if (r.error) missing.push(m)
  }
  for (const m of missing) console.log(`  missing: supabase/migrations/${m.file}${m.needed ? ' (needed for connections)' : ''}`)
  if (missing.some((m) => m.needed))
    stop('Run the missing files above, in order, in the Supabase SQL editor, then run this again.')
  console.log(missing.length === 0 ? '  all tables present' : '  connections can go ahead; run the others when convenient')
}

// ------------------------------------------------------------------ trading 212
const OWNERS: Record<string, string> = { HOPE: 'Hope', VANESSA: 'Vanessa', JOINT: 'Joint' }
const title = (words: string[]) => words.map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' ')

/**
 * Stores one connection per T212_<NAME>_API_KEY / _API_SECRET pair, e.g. HOPE_ISA, HOPE_INVEST, VANESSA_ISA. The name
 * starts with the owner. Each pair needs its own account; it is created if it does not exist.
 */
async function connectTrading212(db: SupabaseClient) {
  const households = await db.from('households').select('id').limit(1)
  const accounts = await db.from('accounts').select('id, name, owner, source, type').eq('is_active', true).order('name')
  if (households.error || accounts.error) stop(`Could not read accounts: ${(households.error ?? accounts.error)!.message}`)
  const existing = await db.from('connections').select('label, account_id').eq('provider', 'trading212')
  if (existing.error) stop(`Could not list connections: ${existing.error.message}`)
  const labelFor = new Map(existing.data!.map((c) => [c.account_id as string, c.label as string]))
  const used = new Map<string, string>()

  const names = settingNames()
    .map((n) => /^T212_([A-Z0-9_]+)_API_KEY$/.exec(n)?.[1])
    .filter((n): n is string => Boolean(n && setting(`T212_${n}_API_KEY`)))
  if (names.length === 0) console.log('  None: add T212_<NAME>_API_KEY and T212_<NAME>_API_SECRET to .env.')

  for (const name of names) {
    const prefix = `T212_${name}`
    const key = setting(`${prefix}_API_KEY`)
    const secret = setting(`${prefix}_API_SECRET`)
    if (!secret) {
      console.log(`  ${name}: skipped, ${prefix}_API_SECRET is missing`)
      continue
    }
    const [first = '', ...rest] = name.split('_')
    const owner = setting(`${prefix}_OWNER`) || OWNERS[first]
    if (!owner) {
      console.log(`  ${name}: skipped. Start the name with HOPE, VANESSA or JOINT, or set ${prefix}_OWNER.`)
      continue
    }
    const named = setting(`${prefix}_ACCOUNT`)
    const isa = rest.length === 0 || rest.join('_') === 'ISA'
    const wanted = named || (isa ? `Stocks & Shares ISA - ${owner}` : `Trading 212 - ${owner} ${title(rest)}`)
    const theirs = accounts.data!.filter((a) => a.owner === owner && a.source === 'trading212')
    let account = accounts.data!.find((a) => a.name === wanted) ?? (!named && rest.length === 0 && theirs.length === 1 ? theirs[0] : undefined)
    if (account && account.type !== 'stocks_shares') {
      console.log(`  ${name}: skipped, "${account.name}" is not a Stocks & Shares account.`)
      continue
    }
    if (!account) {
      const created = await db
        .from('accounts')
        .insert({ household_id: households.data![0]!.id, name: wanted, owner, type: 'stocks_shares', currency: setting(`${prefix}_CURRENCY`) || 'GBP', source: 'trading212' })
        .select('id, name, owner, source, type')
        .single()
      if (created.error) {
        console.log(`  ${name}: could not create the account "${wanted}": ${created.error.message}`)
        continue
      }
      account = created.data
      console.log(`  ${name}: created the account "${wanted}"`)
    }
    const taken = used.get(account!.id as string)
    if (taken) {
      console.log(`  ${name}: skipped, "${account!.name}" already takes the key for ${taken}. Set ${prefix}_ACCOUNT to a different name.`)
      continue
    }
    used.set(account!.id as string, name)
    const { error } = await db.rpc('upsert_t212_connection', {
      p_account_id: account!.id,
      p_label: labelFor.get(account!.id as string) ?? `T212 ${account!.name}`,
      p_owner: account!.owner,
      p_environment: setting(`${prefix}_ENVIRONMENT`) === 'demo' ? 'demo' : 'live',
      p_api_key: key,
      p_api_secret: secret,
    })
    console.log(error ? `  ${name}: could not store the key: ${error.message}` : `  ${name}: key stored (encrypted) for "${account!.name}"`)
  }
}

async function firstSync(url: string, cronSecret: string) {
  // New function secrets take a few seconds to reach the functions.
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = await fetch(`${url}/functions/v1/t212-sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': cronSecret }, body: '{}' }).catch(
      (e: unknown) => String(e),
    )
    if (typeof r !== 'string' && r.ok) {
      const body = (await r.json()) as { results: { connection: string; status: string; positions?: number; message?: string }[] }
      if (body.results.length === 0) console.log('  No Trading 212 connections yet.')
      for (const x of body.results) console.log(`  ${x.connection}: ${x.status}${x.status === 'error' ? '' : `, ${x.positions ?? 0} positions`}${x.message ? ` (${x.message})` : ''}`)
      return
    }
    if (attempt === 5) console.log(`  The sync did not answer: ${typeof r === 'string' ? r : `${r.status} ${await r.text()}`}`)
    else await new Promise((done) => setTimeout(done, 4000))
  }
}

// ------------------------------------------------------------------ main
async function main() {
  const url = projectUrl().replace(/\/$/, '')
  const ref = new URL(url).hostname.split('.')[0]!
  if (!local && !/^[a-z0-9]{10,40}$/.test(ref)) stop(`"${url}" does not look like a hosted Supabase URL. Use --local for the local stack.`)
  console.log(`Project: ${url}`)

  if (!local && !supabaseCli(['projects', 'list'], true)) stop(`Sign in to Supabase first:  npx ${CLI} login   then run this again.`)

  const serviceKey = setting('SUPABASE_SERVICE_ROLE_KEY')
  if (!serviceKey) stop('Add SUPABASE_SERVICE_ROLE_KEY to .env.local (Supabase > Project settings > API keys).')
  const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })

  heading('1. Checking the database')
  await checkDatabase(db)

  heading('2. Function secrets and deployment')
  const cronSecret = setting('CRON_SECRET') || randomBytes(32).toString('hex')
  const redirect = `${url}/functions/v1/monzo-oauth`
  const secrets: Record<string, string> = { CRON_SECRET: cronSecret }
  // One client per Monzo login: MONZO_<NAME>_CLIENT_ID / _SECRET, or the unnamed MONZO_CLIENT_ID / _SECRET.
  const prefixes = settingNames()
    .map((n) => /^(MONZO_(?:[A-Z0-9_]+_)?)CLIENT_ID$/.exec(n)?.[1])
    .filter((x): x is string => Boolean(x && setting(`${x}CLIENT_ID`)))
  const clients: string[] = []
  for (const prefix of prefixes) {
    const id = setting(`${prefix}CLIENT_ID`)
    const secret = setting(`${prefix}CLIENT_SECRET`)
    if (!secret) console.log(`  ${prefix}CLIENT_ID has no ${prefix}CLIENT_SECRET: skipped.`)
    // The developer site's playground shows a user ID and an access token, which are easy to paste by mistake.
    else if (/^(user|acc)_/.test(id) || secret.startsWith('eyJ'))
      console.log(`  ${prefix}*: skipped. Those look like a user ID or access token. Create a confidential client and use its client ID and client secret.`)
    else {
      secrets[`${prefix}CLIENT_ID`] = setting(`${prefix}CLIENT_ID`)
      secrets[`${prefix}CLIENT_SECRET`] = setting(`${prefix}CLIENT_SECRET`)
      clients.push(prefix === 'MONZO_' ? 'shared' : title(prefix.slice(6, -1).split('_')))
    }
  }
  const monzo = clients.length > 0
  if (monzo) Object.assign(secrets, { MONZO_REDIRECT_URI: redirect, APP_URL: setting('APP_URL') || 'http://localhost:5173' })
  console.log(monzo ? `  Monzo clients: ${clients.join(', ')}` : '  Monzo skipped: add MONZO_<NAME>_CLIENT_ID and _CLIENT_SECRET to .env (Monzo has no API key).')
  console.log(`  Redirect URL for every Monzo client at https://developers.monzo.com:  ${redirect}`)
  const lunchflow = setting('LUNCHFLOW_API_KEY')
  if (lunchflow) secrets.LUNCHFLOW_API_KEY = lunchflow
  console.log(lunchflow ? '  Lunch Flow key found: after this, open Transactions > Cards and press "Sync cards now".' : '  Cards skipped: add LUNCHFLOW_API_KEY to .env to sync cards through Lunch Flow.')
  if (local) console.log('  --local: not deploying. Put CRON_SECRET (and the Monzo settings) in supabase/functions/.env and serve the functions.')
  else {
    if (!setSecrets(ref, secrets)) stop('Setting the function secrets failed (see the message above).')
    if (!supabaseCli(['functions', 'deploy', ...FUNCTIONS, '--use-api', '--no-verify-jwt', `--remote=${ref}`, '--yes'])) stop('Deploying the functions failed (see the message above).')
  }

  heading('3. Trading 212 keys')
  console.log('  Keys need READ permissions only. Their API covers Invest and Stocks ISA accounts, not CFD.')
  await connectTrading212(db)

  heading('4. Six-hourly schedule')
  const schedule = await db.rpc('configure_sync', { p_functions_url: local ? 'http://kong:8000/functions/v1' : `${url}/functions/v1`, p_cron_secret: cronSecret })
  console.log(schedule.error ? `  Could not schedule: ${schedule.error.message}` : '  Syncs will run every six hours.')

  heading('Exchange rates')
  const fx = await fetch(`${url}/functions/v1/fx-sync`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-secret': cronSecret }, body: '{}' }).catch((e: unknown) => String(e))
  if (typeof fx !== 'string' && fx.ok) {
    const body = (await fx.json()) as { results: { status: string; saved: number; message?: string }[] }
    for (const x of body.results) console.log(`  ${x.status}: ${x.saved} rates saved${x.message ? ` (${x.message})` : ''}`)
  } else console.log('  The rate update did not answer yet: press "Update now" on the FX page.')
  console.log('  Scheduled updates need supabase/migrations/20260101000016_fx_feed.sql, run once in the SQL editor.')

  heading('5. First Trading 212 sync')
  await firstSync(url, cronSecret)

  heading('Done')
  if (monzo) {
    console.log('  Now open the app, go to Transactions > Monzo and press Connect (each of you, once).')
    console.log('  Approve access in the Monzo app, then press "Sync Monzo now" within five minutes to get full history.')
  }
  console.log('  Run `npm run connect` again after changing anything in .env.')
}

await main()
