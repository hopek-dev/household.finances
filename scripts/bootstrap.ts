// One-off: creates the household, the two allowed users (Hope, Vanessa) and seeds reference data.
// Needs the SERVICE ROLE key, so run it from your machine only; never ship it to the browser.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... HOPE_EMAIL=... [VANESSA_EMAIL=...] node scripts/bootstrap.ts
//
// Either email may be omitted to add that person later; only the ones given are created.
//
// Idempotent: re-running reuses the existing household and users.
import { createClient } from '@supabase/supabase-js'

const need = (k: string): string => {
  const v = process.env[k]
  if (!v) throw new Error(`Missing env var ${k}`)
  return v
}

const admin = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { autoRefreshToken: false, persistSession: false },
})

const people = [
  { name: 'Hope', email: process.env.HOPE_EMAIL?.toLowerCase() },
  { name: 'Vanessa', email: process.env.VANESSA_EMAIL?.toLowerCase() },
].filter((p): p is { name: 'Hope' | 'Vanessa'; email: string } => Boolean(p.email))
if (people.length === 0) throw new Error('Set HOPE_EMAIL and/or VANESSA_EMAIL')

async function findUserId(email: string): Promise<string | undefined> {
  // Two users only, so a single page is enough.
  const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 100 })
  if (error) throw error
  return data.users.find((u) => u.email?.toLowerCase() === email)?.id
}

async function main() {
  let { data: household } = await admin.from('households').select('id').limit(1).maybeSingle()
  if (!household) {
    const { data, error } = await admin.from('households').insert({ name: 'Hope & Vanessa' }).select('id').single()
    if (error) throw error
    household = data
  }
  const householdId = household.id

  for (const p of people) {
    let userId = await findUserId(p.email)
    if (!userId) {
      const { data, error } = await admin.auth.admin.createUser({ email: p.email, email_confirm: true })
      if (error) throw error
      userId = data.user.id
    }
    const { error } = await admin
      .from('household_members')
      .upsert({ user_id: userId, household_id: householdId, display_name: p.name })
    if (error) throw error
    console.log(`member ready: ${p.name} <${p.email}>`)
  }

  const { error } = await admin.rpc('seed_household', { hid: householdId })
  if (error) throw error
  console.log(`household ${householdId} seeded`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
