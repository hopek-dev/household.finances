// Tells the database where the Edge Functions live and the secret the scheduler presents (both go in Vault).
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
//   node scripts/configure_sync.ts <functions base url> <cron secret>
//
// Hosted:  https://<project-ref>.supabase.co/functions/v1
// Local:   from inside the database container, e.g. http://kong:8000/functions/v1
// The cron secret must equal CRON_SECRET in the function's secrets (`supabase secrets set CRON_SECRET=...`).
import { createClient } from '@supabase/supabase-js'

const need = (k: string): string => {
  const v = process.env[k]
  if (!v) throw new Error(`Missing env var ${k}`)
  return v
}
const [functionsUrl, cronSecret] = process.argv.slice(2)
if (!functionsUrl || !cronSecret) throw new Error('Usage: node scripts/configure_sync.ts <functions base url> <cron secret>')

const admin = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { autoRefreshToken: false, persistSession: false },
})
const { error } = await admin.rpc('configure_sync', { p_functions_url: functionsUrl.replace(/\/$/, ''), p_cron_secret: cronSecret })
if (error) throw new Error(`configure_sync failed: ${error.message}`)
console.log('Sync schedule configured (runs every six hours).')
