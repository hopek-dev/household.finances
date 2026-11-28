// Syncs Trading 212 accounts: balance snapshot + open positions. READ-ONLY toward Trading 212.
//
// Callable two ways (verify_jwt is off in config.toml because publishable keys are not JWTs, so this
// function authenticates the caller itself):
//   - a signed-in household member (Authorization: Bearer <user access token>): syncs that household
//   - the scheduler (header x-cron-secret equal to the CRON_SECRET function secret): syncs every household
// Credentials are read from Vault through a service-role-only SQL function and never returned or logged.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { adminClient, authenticate, cors, json, rateToGbp } from '../_shared/auth.ts'
import {
  createT212Client,
  parseAccountSummary,
  parsePositions,
  T212Error,
  totalValueCheck,
  type T212Environment,
} from '../_shared/t212.ts'

interface ConnectionRow {
  id: string
  household_id: string
  label: string
  environment: T212Environment
  account_id: string | null
}

interface Outcome {
  connection: string
  status: 'ok' | 'partial' | 'error'
  positions?: number
  message?: string
}

async function syncConnection(admin: SupabaseClient, c: ConnectionRow): Promise<Outcome> {
  const { data: run, error: runErr } = await admin
    .from('sync_runs')
    .insert({ household_id: c.household_id, provider: 'trading212', connection_id: c.id })
    .select('id')
    .single()
  if (runErr) return { connection: c.label, status: 'error', message: `sync_runs: ${runErr.message}` }

  const finish = async (status: 'ok' | 'partial' | 'error', rows: number, message?: string): Promise<Outcome> => {
    const now = new Date().toISOString()
    await admin.from('sync_runs').update({ status, rows, error: message ?? null, finished_at: now }).eq('id', run.id)
    await admin
      .from('connections')
      .update(status === 'error' ? { status: 'error', last_error: message ?? 'Sync failed' } : { status: 'active', last_error: message ?? null, last_synced_at: now })
      .eq('id', c.id)
    await admin.from('audit_log').insert({
      household_id: c.household_id,
      action: 'SYNC',
      table_name: 'connections',
      row_id: c.id,
      new_data: { provider: 'trading212', status, rows, message: message ?? null },
    })
    return { connection: c.label, status, positions: rows, ...(message ? { message } : {}) }
  }

  try {
    if (!c.account_id) throw new T212Error('Connection is not linked to an account')

    const { data: creds, error: credErr } = await admin.rpc('get_connection_credentials', { p_connection_id: c.id })
    const cred = Array.isArray(creds) ? creds[0] : creds
    if (credErr || !cred) throw new T212Error('Stored credentials could not be read')

    const override = Deno.env.get('T212_BASE_URL_OVERRIDE') // local mock only; unset in production
    const t212 = createT212Client({
      apiKey: cred.api_key,
      apiSecret: cred.api_secret,
      environment: cred.environment as T212Environment,
      ...(override ? { baseUrl: override } : {}),
    })

    const summary = parseAccountSummary(await t212.get('/equity/account/summary'))
    const positions = parsePositions(await t212.get('/equity/positions'))

    const { data: account, error: accErr } = await admin
      .from('accounts')
      .select('id, currency, external_account_id')
      .eq('id', c.account_id)
      .single()
    if (accErr || !account) throw new T212Error('Linked account not found')
    if (account.currency.trim() !== summary.currency) {
      throw new T212Error(`Account currency ${account.currency.trim()} differs from Trading 212's ${summary.currency}`)
    }
    const externalId = String(summary.id)
    if (account.external_account_id && account.external_account_id !== externalId) {
      throw new T212Error('Trading 212 account number changed; refusing to overwrite this account')
    }
    if (!account.external_account_id) {
      const { error } = await admin.from('accounts').update({ external_account_id: externalId, source: 'trading212' }).eq('id', account.id)
      if (error) throw new T212Error(`Could not link account number: ${error.message}`)
    }

    // Balance. totalValue is documented ambiguously; if it differs from cash + investments, use the
    // whole-account figure (cash + investments) and say so.
    const check = totalValueCheck(summary)
    const nativeValue = check.matches ? summary.totalValue : check.cashPlusInvestments
    const rate = await rateToGbp(admin, c.household_id, summary.currency).catch((e: Error) => {
      throw new T212Error(e.message)
    })
    const today = new Date().toISOString().slice(0, 10)
    const { error: snapErr } = await admin.from('balance_snapshots').upsert(
      { household_id: c.household_id, account_id: account.id, as_of_date: today, native_value: nativeValue, fx_rate_to_gbp: rate, source: 'trading212' },
      { onConflict: 'account_id,as_of_date' },
    )
    if (snapErr) throw new T212Error(`Could not save balance: ${snapErr.message}`)

    // Positions: replace the connection's set.
    const syncedAt = new Date().toISOString()
    const rows = positions.map((p) => ({
      household_id: c.household_id,
      connection_id: c.id,
      account_id: account.id,
      ticker: p.ticker,
      isin: p.isin,
      name: p.name,
      instrument_currency: p.instrumentCurrency,
      quantity: p.quantity,
      average_price_paid: p.averagePricePaid,
      current_price: p.currentPrice,
      opened_at: p.createdAt,
      wallet_currency: p.walletCurrency,
      current_value: p.currentValue,
      total_cost: p.totalCost,
      unrealized_pl: p.unrealizedProfitLoss,
      fx_impact: p.fxImpact,
      synced_at: syncedAt,
    }))
    if (rows.length > 0) {
      const { error } = await admin.from('positions').upsert(rows, { onConflict: 'connection_id,ticker' })
      if (error) throw new T212Error(`Could not save positions: ${error.message}`)
    }
    const { error: delErr } = await admin.from('positions').delete().eq('connection_id', c.id).lt('synced_at', syncedAt)
    if (delErr) throw new T212Error(`Could not clear closed positions: ${delErr.message}`)

    return await finish(
      check.matches ? 'ok' : 'partial',
      rows.length,
      check.matches
        ? undefined
        : `totalValue (${summary.totalValue}) differs from cash + investments (${check.cashPlusInvestments}); the balance uses cash + investments`,
    )
  } catch (e) {
    // T212Error messages never contain credentials; anything else is reduced to a generic message.
    return await finish('error', 0, e instanceof T212Error ? e.message : 'Unexpected error during sync')
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const admin = adminClient()
  if (!admin) return json({ error: 'Function is not configured' }, 500)
  const caller = await authenticate(req, admin)
  if (caller instanceof Response) return caller

  const body = (await req.json().catch(() => ({}))) as { connection_id?: string }
  let q = admin.from('connections').select('id, household_id, label, environment, account_id').eq('provider', 'trading212').in('status', ['active', 'error'])
  if (caller.kind === 'member') q = q.eq('household_id', caller.householdId)
  if (body.connection_id) q = q.eq('id', body.connection_id)
  const { data: connections, error } = await q
  if (error) return json({ error: 'Could not list connections' }, 500)

  const results: Outcome[] = []
  for (const c of (connections ?? []) as ConnectionRow[]) results.push(await syncConnection(admin, c))
  return json({ results })
})
