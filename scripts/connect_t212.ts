// Stores a Trading 212 API key + secret in Supabase Vault and links them to an account.
// Run from your machine only: the key never goes through the browser.
//
//   read -rs T212_API_KEY;    export T212_API_KEY       # paste, Enter (hidden)
//   read -rs T212_API_SECRET; export T212_API_SECRET
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//     node scripts/connect_t212.ts --account "Stocks & Shares ISA - Hope" --label "T212 ISA Hope" [--environment demo]
//
// Create the key in the Trading 212 app with READ-ONLY permissions only (account data and portfolio):
// this app never places orders, and its client cannot. Re-running with the same label rotates the key.
import { createClient } from '@supabase/supabase-js'
import { parseArgs } from 'node:util'

const need = (k: string): string => {
  const v = process.env[k]
  if (!v) throw new Error(`Missing env var ${k}`)
  return v
}

const { values } = parseArgs({
  options: {
    account: { type: 'string' },
    label: { type: 'string' },
    environment: { type: 'string', default: 'live' },
  },
})
if (!values.account || !values.label) throw new Error('Usage: --account "<account name>" --label "<connection label>" [--environment live|demo]')
if (values.environment !== 'live' && values.environment !== 'demo') throw new Error('--environment must be live or demo')

const admin = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { autoRefreshToken: false, persistSession: false },
})

const { data: account, error } = await admin.from('accounts').select('id, owner, source').eq('name', values.account).single()
if (error || !account) throw new Error(`No account named "${values.account}" (${error?.message ?? 'not found'})`)

const { data: id, error: rpcErr } = await admin.rpc('upsert_t212_connection', {
  p_account_id: account.id,
  p_label: values.label,
  p_owner: account.owner,
  p_environment: values.environment,
  p_api_key: need('T212_API_KEY'),
  p_api_secret: need('T212_API_SECRET'),
})
if (rpcErr) throw new Error(`Could not store the connection: ${rpcErr.message}`)
console.log(`Connection "${values.label}" stored (id ${id}) and linked to "${values.account}". Run a sync from the Investments page.`)
