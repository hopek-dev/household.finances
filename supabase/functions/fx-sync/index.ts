// Stores today's exchange rates for each household's currencies. Callable by a signed-in member or the scheduler.
// A rate typed or imported for a day is never replaced: only days with no rate, or the feed's own, are written.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { adminClient, authenticate, cors, json } from '../_shared/auth.ts'
import { fetchRates, FX_SOURCE, FxError } from '../_shared/fxFeed.ts'

const need = <T>(r: { data: T; error: { message: string } | null }, doing: string): T => {
  if (r.error) throw new FxError(`${doing}: ${r.error.message}`)
  return r.data
}

async function syncHousehold(admin: SupabaseClient, householdId: string) {
  const run = need(await admin.from('sync_runs').insert({ household_id: householdId, provider: 'fx' }).select('id').single(), 'Could not start the update') as { id: string }
  let status: 'ok' | 'partial' | 'error' = 'ok'
  let saved = 0
  let kept = 0
  let message: string | null = null
  try {
    const currencies: string[] = []
    for (const table of ['fx_rates', 'accounts', 'loans']) {
      const rows = need(await admin.from(table).select('currency').eq('household_id', householdId).limit(5000), 'Could not read currencies') as { currency: string }[]
      currencies.push(...rows.map((r) => r.currency))
    }
    // The London date, which is the app's "today".
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date())
    const { rates, missing } = await fetchRates(currencies, today)
    for (const r of rates) {
      const existing = need(
        await admin.from('fx_rates').select('source, is_override').eq('household_id', householdId).eq('currency', r.currency).eq('as_of', r.as_of).maybeSingle(),
        'Could not read rates',
      ) as { source: string; is_override: boolean } | null
      if (existing && (existing.is_override || existing.source !== FX_SOURCE)) {
        kept++
        continue
      }
      need(
        await admin.from('fx_rates').upsert({ household_id: householdId, ...r, source: FX_SOURCE, is_override: false }, { onConflict: 'household_id,currency,as_of' }),
        'Could not save a rate',
      )
      saved++
    }
    if (missing.length > 0) {
      status = 'partial'
      message = `No feed rate for ${missing.join(', ')}: set it by hand.`
    }
  } catch (e) {
    status = 'error'
    message = e instanceof FxError ? e.message : 'Unexpected error while updating rates'
  }
  await admin.from('sync_runs').update({ status, rows: saved, error: message, finished_at: new Date().toISOString() }).eq('id', run.id)
  await admin.from('audit_log').insert({ household_id: householdId, action: 'SYNC', table_name: 'fx_rates', row_id: run.id, new_data: { provider: 'fx', status, saved, kept, message } })
  return { status, saved, kept, ...(message ? { message } : {}) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const admin = adminClient()
  if (!admin) return json({ error: 'Function is not configured' }, 500)
  const caller = await authenticate(req, admin)
  if (caller instanceof Response) return caller

  let households: string[]
  if (caller.kind === 'member') households = [caller.householdId]
  else {
    const { data, error } = await admin.from('households').select('id')
    if (error) return json({ error: 'Could not list households' }, 500)
    households = data.map((h) => h.id as string)
  }
  const results = []
  for (const id of households) {
    try {
      results.push(await syncHousehold(admin, id))
    } catch (e) {
      results.push({ status: 'error' as const, saved: 0, kept: 0, message: e instanceof FxError ? e.message : 'Unexpected error while updating rates' })
    }
  }
  return json({ results })
})
