// One guided command to connect Trading 212 and Monzo to your Supabase project:  npm run connect
//
// It checks the database, deploys the three Edge Functions, stores the secrets, runs a first Trading 212 sync and
// schedules the six-hourly syncs. Keys are typed at hidden prompts in this terminal and go straight to Supabase
// (Vault for Trading 212 keys, function secrets for the Monzo client): never to the browser, a file in the project,
// or a command line. Safe to run again, for example to replace a key.
//
//   --local   use the local stack (skips deploying and function secrets; run `supabase functions serve` yourself)
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const CLI = 'supabase@3.4.0'
const FUNCTIONS = ['t212-sync', 'monzo-oauth', 'monzo-sync']
const local = process.argv.includes('--local')

// ------------------------------------------------------------------ prompts
// CONNECT_PIPED=1 (used to test the script) reads the answers from piped input instead, one per line.
const piped = process.env.CONNECT_PIPED ? readFileSync(0, 'utf8').split(/\r?\n/) : null
if (!piped && !process.stdin.isTTY) {
  console.error('This terminal cannot hide what you type. Run `npm run connect` in PowerShell or the VS Code terminal.')
  process.exit(1)
}

function ask(question: string, fallback = ''): Promise<string> {
  const text = `${question}${fallback ? ` [${fallback}]` : ''}: `
  if (piped) {
    process.stdout.write(`${text}\n`)
    return Promise.resolve((piped.shift() ?? '').trim() || fallback)
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  return new Promise((resolve) =>
    rl.question(text, (answer) => {
      rl.close()
      resolve(answer.trim() || fallback)
    }),
  )
}

/** Reads a secret without echoing it. */
function askHidden(question: string): Promise<string> {
  if (piped) return ask(question)
  process.stdout.write(`${question} (hidden, paste then press Enter): `)
  const input = process.stdin
  input.setRawMode(true)
  input.resume()
  input.setEncoding('utf8')
  return new Promise((resolve) => {
    let value = ''
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          input.off('data', onData)
          input.setRawMode(false)
          input.pause()
          process.stdout.write('\n')
          return resolve(value.trim())
        }
        if (ch === '\u0003') {
          input.setRawMode(false)
          process.exit(130)
        }
        if (ch === '\u007f' || ch === '\b') value = value.slice(0, -1)
        else if (ch >= ' ') value += ch
      }
    }
    input.on('data', onData)
  })
}

const yes = async (question: string, fallback: 'y' | 'n') => (await ask(`${question} (y/n)`, fallback)).toLowerCase().startsWith('y')
const heading = (text: string) => console.log(`\n— ${text}`)
function stop(message: string): never {
  console.error(`\n${message}`)
  process.exit(1)
}

// ------------------------------------------------------------------ project
/** A setting from .env.local or .env (both git-ignored). Never give a secret a VITE_ name: those reach the browser. */
function fromEnvFiles(name: string): string {
  for (const file of ['.env.local', '.env']) {
    // Spaces around "=" are allowed, as Vite allows them.
    const line = existsSync(file) ? new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*(.+)$`, 'm').exec(readFileSync(file, 'utf8')) : null
    if (line) return line[1]!.trim().replace(/^["']|["']$/g, '')
  }
  return ''
}

function projectUrl(): string {
  if (process.env.SUPABASE_URL) return process.env.SUPABASE_URL
  if (local) return 'http://127.0.0.1:58321'
  const line = existsSync('.env.local') ? /^VITE_SUPABASE_URL=(.+)$/m.exec(readFileSync('.env.local', 'utf8')) : null
  if (!line) stop('No VITE_SUPABASE_URL in .env.local. Add it (see .env.example) or set SUPABASE_URL.')
  return line![1]!.trim().replace(/^["']|["']$/g, '')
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
    return supabaseCli(['secrets', 'set', '--env-file', `"${file}"`, `--remote=${ref}`])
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
async function connectTrading212(db: SupabaseClient): Promise<number> {
  const accounts = await db.from('accounts').select('id, name, owner').eq('type', 'stocks_shares').eq('is_active', true).order('name')
  if (accounts.error) stop(`Could not list accounts: ${accounts.error.message}`)
  const existing = await db.from('connections').select('label, account_id').eq('provider', 'trading212')
  if (existing.error) stop(`Could not list connections: ${existing.error.message}`)
  const labelFor = new Map(existing.data!.map((c) => [c.account_id as string, c.label as string]))
  console.log('  Create each key in the Trading 212 app with READ permissions only (account data and portfolio).')
  console.log('  Their API covers Invest and Stocks ISA accounts, not CFD.')

  let stored = 0
  for (const a of accounts.data!) {
    const connected = labelFor.has(a.id as string)
    if (!(await yes(`  ${connected ? 'Replace the key for' : 'Connect'} "${a.name}"?`, connected || /cfd|mtn/i.test(a.name as string) ? 'n' : 'y'))) continue
    const key = await askHidden('    API key')
    const secret = await askHidden('    API secret')
    if (!key || !secret) {
      console.log('    Skipped: both the key and the secret are needed.')
      continue
    }
    const environment = (await ask('    live or demo', 'live')) === 'demo' ? 'demo' : 'live'
    const { error } = await db.rpc('upsert_t212_connection', {
      p_account_id: a.id,
      p_label: labelFor.get(a.id as string) ?? `T212 ${a.name}`,
      p_owner: a.owner,
      p_environment: environment,
      p_api_key: key,
      p_api_secret: secret,
    })
    if (error) console.log(`    Could not store it: ${error.message}`)
    else {
      stored++
      console.log('    Stored (encrypted).')
    }
  }
  return stored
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

  const saved = process.env.SUPABASE_SERVICE_ROLE_KEY || fromEnvFiles('SUPABASE_SERVICE_ROLE_KEY')
  if (saved) console.log('Using the service_role key from your environment or .env file.')
  const serviceKey = saved || (await askHidden('Supabase service_role (secret) key, from Project settings > API keys'))
  if (!serviceKey) stop('The service_role key is needed.')
  const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })

  heading('1. Checking the database')
  await checkDatabase(db)

  heading('2. Function secrets and deployment')
  const cronSecret = process.env.CRON_SECRET || randomBytes(32).toString('hex')
  const redirect = `${url}/functions/v1/monzo-oauth`
  const secrets: Record<string, string> = { CRON_SECRET: cronSecret }
  let monzo = false
  console.log('  Monzo has no API key: create a client at https://developers.monzo.com, set it to "confidential",')
  console.log(`  and give it this redirect URL:  ${redirect}`)
  if (await yes('  Set up Monzo now?', 'y')) {
    const id = await ask('  Monzo client ID')
    const secret = await askHidden('  Monzo client secret')
    if (id && secret) {
      Object.assign(secrets, {
        MONZO_CLIENT_ID: id,
        MONZO_CLIENT_SECRET: secret,
        MONZO_REDIRECT_URI: redirect,
        APP_URL: await ask('  Address you open this app at', 'http://localhost:5173'),
      })
      monzo = true
    } else console.log('  Skipped Monzo: both the client ID and secret are needed.')
  }
  if (local) console.log('  --local: not deploying. Put CRON_SECRET (and the Monzo settings) in supabase/functions/.env and serve the functions.')
  else {
    if (!setSecrets(ref, secrets)) stop('Setting the function secrets failed (see the message above).')
    if (!supabaseCli(['functions', 'deploy', ...FUNCTIONS, '--use-api', '--no-verify-jwt', `--remote=${ref}`])) stop('Deploying the functions failed (see the message above).')
  }

  heading('3. Trading 212 keys')
  await connectTrading212(db)

  heading('4. Six-hourly schedule')
  const schedule = await db.rpc('configure_sync', { p_functions_url: local ? 'http://kong:8000/functions/v1' : `${url}/functions/v1`, p_cron_secret: cronSecret })
  console.log(schedule.error ? `  Could not schedule: ${schedule.error.message}` : '  Syncs will run every six hours.')

  heading('5. First Trading 212 sync')
  await firstSync(url, cronSecret)

  heading('Done')
  if (monzo) {
    console.log('  Now open the app, go to Transactions and press "Connect Monzo" (each of you, once).')
    console.log('  Approve access in the Monzo app, then press "Sync Monzo now" within five minutes to get full history.')
  }
  console.log('  Run `npm run connect` again whenever you need to add or replace a key.')
}

await main()
