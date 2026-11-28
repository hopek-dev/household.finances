// Imports accounts, FX rates and current balances from the workbook extract (scripts/extract_workbook.py).
// Needs the SERVICE ROLE (or secret) key, so run it from your machine only.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import_workbook.ts reference/workbook-extract.json [YYYY-MM-DD]
//
// The optional date is the balance snapshot date (default: today). Idempotent: re-running updates the
// same accounts, rates and that day's snapshots. Afterwards run `npm run reconcile`.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

interface Extract {
  accounts: { name: string; owner: string; type: string; currency: string; native: number; source: string; notes: string | null }[]
  fx: { currency: string; rate_to_gbp: number; as_of: string | null; source: string | null }[]
  budget?: { budget_year: number; lines: { category: string; kind: string; plan_annual: number; actuals: Record<string, number> }[] }
}

const need = (k: string): string => {
  const v = process.env[k]
  if (!v) throw new Error(`Missing env var ${k}`)
  return v
}
const fail = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`${what}: ${error.message}`)
}

const [file, dateArg] = process.argv.slice(2)
if (!file) throw new Error('Usage: node scripts/import_workbook.ts <extract.json> [snapshot date]')
const snapshotDate = dateArg ?? new Date().toISOString().slice(0, 10)
const extract = JSON.parse(readFileSync(file, 'utf8')) as Extract

const admin = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { autoRefreshToken: false, persistSession: false },
})

const { data: households, error: hErr } = await admin.from('households').select('id')
fail('households', hErr)
if (households?.length !== 1) throw new Error(`Expected exactly one household, found ${households?.length}. Add an allowed email first (README: "Who can sign in").`)
const household_id = households[0]!.id

const { data: run, error: runErr } = await admin
  .from('sync_runs')
  .insert({ household_id, provider: 'workbook_import' })
  .select('id')
  .single()
fail('sync_runs', runErr)

try {
  // FX: skip GBP (seeded). Rates are stored at 8 decimal places.
  const fxRows = extract.fx
    .filter((r) => r.currency !== 'GBP' && r.as_of)
    .map((r) => ({
      household_id,
      currency: r.currency,
      rate_to_gbp: Number(r.rate_to_gbp.toFixed(8)),
      as_of: r.as_of!,
      source: r.source ?? 'workbook',
      is_override: false,
    }))
  const fx = await admin.from('fx_rates').upsert(fxRows, { onConflict: 'household_id,currency,as_of' })
  fail('fx_rates', fx.error)

  const accRows = extract.accounts.map((a) => ({
    household_id,
    name: a.name,
    owner: a.owner as 'Hope' | 'Vanessa' | 'Joint',
    type: a.type as 'cash',
    currency: a.currency,
    source: a.source as 'manual',
    notes: a.notes,
  }))
  const acc = await admin.from('accounts').upsert(accRows, { onConflict: 'household_id,name' }).select('id, name, currency')
  fail('accounts', acc.error)

  const rateOf = (ccy: string) => (ccy === 'GBP' ? 1 : Number(fxRows.find((r) => r.currency === ccy)?.rate_to_gbp))
  const snaps = acc.data!.map((a) => {
    const native = extract.accounts.find((x) => x.name === a.name)!.native
    const fx_rate_to_gbp = rateOf(a.currency)
    if (!(fx_rate_to_gbp > 0)) throw new Error(`No FX rate for ${a.currency} (${a.name})`)
    return { household_id, account_id: a.id, as_of_date: snapshotDate, native_value: native, fx_rate_to_gbp, source: 'workbook_import' }
  })
  const sn = await admin.from('balance_snapshots').upsert(snaps, { onConflict: 'account_id,as_of_date' })
  fail('balance_snapshots', sn.error)

  // Budget plan (annual per category) and typed monthly actuals for months that have finished. Zero actuals are
  // skipped (they would only mask real transactions), as are future months, which hold plan values (D2).
  let budgetRows = 0
  if (extract.budget) {
    const { data: cats, error: catErr } = await admin.from('categories').select('id, name').eq('household_id', household_id)
    fail('categories', catErr)
    const idOf = new Map(cats!.map((c) => [c.name, c.id]))
    const currentMonth = snapshotDate.slice(0, 7)
    const plans: { household_id: string; budget_year: number; category_id: string; plan_annual: number }[] = []
    const overrides: { household_id: string; month: string; category_id: string; amount: number; notes: string }[] = []
    for (const l of extract.budget.lines) {
      const category_id = idOf.get(l.category)
      if (!category_id) throw new Error(`Budget category "${l.category}" is not in the database (seed_household)`)
      plans.push({ household_id, budget_year: extract.budget.budget_year, category_id, plan_annual: l.plan_annual })
      for (const [month, amount] of Object.entries(l.actuals)) {
        if (month >= currentMonth || amount === 0) continue
        overrides.push({ household_id, month: `${month}-01`, category_id, amount, notes: 'Imported from the workbook' })
      }
    }
    const p = await admin.from('budget_plans').upsert(plans, { onConflict: 'household_id,budget_year,category_id' })
    fail('budget_plans', p.error)
    const o = await admin.from('monthly_actual_overrides').upsert(overrides, { onConflict: 'household_id,month,category_id' })
    fail('monthly_actual_overrides', o.error)
    budgetRows = plans.length + overrides.length
    console.log(`Imported ${plans.length} budget lines and ${overrides.length} monthly actuals.`)
  }

  const rows = fxRows.length + accRows.length + snaps.length + budgetRows
  await admin.from('sync_runs').update({ status: 'ok', rows, finished_at: new Date().toISOString() }).eq('id', run!.id)
  console.log(`Imported ${accRows.length} accounts, ${fxRows.length} FX rates, ${snaps.length} balances (snapshot ${snapshotDate}).`)
} catch (e) {
  await admin
    .from('sync_runs')
    .update({ status: 'error', error: e instanceof Error ? e.message : String(e), finished_at: new Date().toISOString() })
    .eq('id', run!.id)
  throw e
}
