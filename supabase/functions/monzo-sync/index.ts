// Syncs Monzo: discovers a person's accounts, saves balances and imports transactions. READ-ONLY toward Monzo.
// Callable by a signed-in member (their household) or the scheduler (x-cron-secret), like t212-sync.
// Tokens are read from Vault via service-role-only SQL functions; they are refreshed here when near expiry
// (Monzo invalidates the old refresh token, so the new pair is stored immediately).
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { adminClient, authenticate, cors, json, rateToGbp } from '../_shared/auth.ts'
import {
  createMonzoClient,
  fetchTransactions,
  londonDate,
  minorToDecimal,
  MonzoError,
  parseAccounts,
  parseBalance,
  refreshTokens,
  type MonzoAccount,
  getMerchant,
  type MonzoMerchant,
} from '../_shared/monzo.ts'
import { clientFor, friendlyMonzoName } from '../_shared/monzoProfiles.ts'

interface ConnectionRow {
  id: string
  household_id: string
  label: string
  owner: 'Hope' | 'Vanessa' | 'Joint'
  sync_cursor: string | null
}
interface Outcome {
  connection: string
  status: 'ok' | 'partial' | 'error'
  accounts?: number
  transactions?: number
  message?: string
  /** Informational lines (not errors), e.g. accounts Monzo returned that are not synced. */
  notes?: string[]
}

const OVERLAP_MS = 7 * 24 * 60 * 60 * 1000 // re-read a week so pending items that later settle are updated
const REFRESH_MARGIN_MS = 5 * 60 * 1000
/** Nothing before 2026 is imported (the app ignores it). */
const HISTORY_START = Date.parse('2026-01-01T00:00:00Z')
/** One request per new shop, so a run is capped to stay inside the function's time limit. */
const MAX_MERCHANT_LOOKUPS = 100

interface Rule {
  id: string
  match_field: 'merchant' | 'description' | 'monzo_category'
  match_type: 'equals' | 'contains' | 'starts_with'
  match_value: string
  category_id: string | null
  is_transfer: boolean
  priority: number
  is_suggestion: boolean
}

// Same semantics as src/lib/finance/categorise.ts (kept in sync by hand: the function cannot import src/).
function categorise(t: { description: string; merchant: string | null; merchant_name: string | null; monzo_category: string | null }, rules: Rule[]) {
  const n = (v: string | null) => (v ?? '').trim().toLowerCase()
  const ordered = rules.filter((r) => !r.is_suggestion).sort((a, b) => a.priority - b.priority)
  for (const r of ordered) {
    // A rule on the description or merchant also matches the merchant's name.
    const values = [n(t[r.match_field]), r.match_field === 'monzo_category' ? '' : n(t.merchant_name)].filter(Boolean)
    const target = n(r.match_value)
    if (!target) continue
    const hit = values.some((value) => (r.match_type === 'equals' ? value === target : r.match_type === 'contains' ? value.includes(target) : value.startsWith(target)))
    if (hit) return { category_id: r.is_transfer ? null : r.category_id, is_transfer: r.is_transfer }
  }
  return { category_id: null, is_transfer: false }
}

async function syncConnection(admin: SupabaseClient, c: ConnectionRow): Promise<Outcome> {
  // One run per connection at a time: refresh tokens are one-shot, so two runs could lock the connection out.
  const since = new Date(Date.now() - 5 * 60 * 1000).toISOString()
  const { data: running } = await admin
    .from('sync_runs')
    .select('id')
    .eq('connection_id', c.id)
    .eq('status', 'running')
    .gt('started_at', since)
    .limit(1)
  if (running && running.length > 0) return { connection: c.label, status: 'partial', message: 'A sync is already running' }

  const { data: run, error: runErr } = await admin
    .from('sync_runs')
    .insert({ household_id: c.household_id, provider: 'monzo', connection_id: c.id })
    .select('id')
    .single()
  if (runErr) return { connection: c.label, status: 'error', message: `sync_runs: ${runErr.message}` }

  const finish = async (status: 'ok' | 'partial' | 'error', rows: number, extra: Partial<Outcome>, message?: string): Promise<Outcome> => {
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
      new_data: { provider: 'monzo', status, rows, message: message ?? null },
    })
    return { connection: c.label, status, ...extra, ...(message ? { message } : {}) }
  }

  const issues: string[] = []
  try {
    const apiBase = Deno.env.get('MONZO_API_BASE_OVERRIDE')

    // ---- tokens (refresh when close to expiry)
    const { data: tk, error: tkErr } = await admin.rpc('get_monzo_tokens', { p_connection_id: c.id })
    const tok = Array.isArray(tk) ? tk[0] : tk
    if (tkErr || !tok) throw new MonzoError('Stored Monzo credentials could not be read')
    let accessToken: string = tok.access_token
    const expiresAt = tok.token_expires_at ? new Date(tok.token_expires_at) : new Date(0)
    if (expiresAt.getTime() - Date.now() < REFRESH_MARGIN_MS) {
      if (!tok.refresh_token) throw new MonzoError('Monzo token expired and this client has no refresh token: reconnect Monzo')
      const client = clientFor(Deno.env.toObject(), c.label)
      if (!client) throw new MonzoError('No Monzo client is configured for this connection')
      const fresh = await refreshTokens({ ...client, refreshToken: tok.refresh_token, ...(apiBase ? { apiBase } : {}) }).catch(() => {
        throw new MonzoError('Monzo refused the refresh token: reconnect Monzo')
      })
      const { error } = await admin.rpc('update_monzo_tokens', {
        p_connection_id: c.id,
        p_access: fresh.accessToken,
        p_refresh: fresh.refreshToken,
        p_expires_at: fresh.expiresAt.toISOString(),
      })
      if (error) throw new MonzoError('Could not store the refreshed Monzo tokens')
      accessToken = fresh.accessToken
    }
    const client = createMonzoClient({ accessToken, ...(apiBase ? { baseUrl: apiBase } : {}) })

    // ---- accounts: the docs give only id, description, created, so classify by the documented account_type filter
    const found = new Map<string, MonzoAccount>()
    for (const [kind, type] of [['current', 'uk_retail'], ['joint', 'uk_retail_joint']] as const) {
      for (const a of parseAccounts(await client.get('/accounts', { account_type: type }), kind)) found.set(a.id, a)
    }
    if (found.size === 0) throw new MonzoError('Monzo returned no accounts. Approve access in the Monzo app, then sync again.')

    // Which accounts does Monzo hand over without a type filter? Anything beyond the two documented types is
    // reported (not stored) so it is visible whether connected or other account types are available through the API.
    const notes: string[] = []
    try {
      const everything = parseAccounts(await client.get('/accounts'), 'current')
      const extra = everything.filter((a) => !found.has(a.id))
      if (extra.length > 0) notes.push(`Monzo also returned ${extra.length} account(s) that are not synced: ${extra.map((a) => `${a.description} (${a.id})`).join(', ')}`)
      else notes.push(`Monzo returns ${everything.length} account(s) in total, all synced. Accounts linked from other banks inside the Monzo app are not among them.`)
    } catch {
      notes.push('Could not list all Monzo accounts without a filter.')
    }

    const { data: rulesData } = await admin.from('category_rules').select('*').eq('household_id', c.household_id)
    const rules = (rulesData ?? []) as Rule[]

    const to = new Date(Date.now() + 60_000)
    let txnCount = 0
    let allOk = true

    // Shops already looked up, from earlier syncs.
    const shops = new Map<string, MonzoMerchant>()
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await admin
        .from('transactions')
        .select('merchant, merchant_name, merchant_category, merchant_emoji')
        .eq('household_id', c.household_id)
        .not('merchant_name', 'is', null)
        .order('id')
        .range(offset, offset + 999)
      if (error) throw new MonzoError('The database is missing the merchant columns: run migration 20260101000012_monzo_details.sql')
      for (const r of data) if (r.merchant) shops.set(r.merchant, { name: r.merchant_name, category: r.merchant_category, emoji: r.merchant_emoji })
      if (data.length < 1000) break
    }
    let lookups = 0
    let failures = 0
    const tried = new Set<string>()
    /** Looks up one shop through one of its transactions; gives up for this run after repeated refusals. */
    const lookUp = async (merchant: string, transactionId: string) => {
      if (shops.has(merchant) || tried.has(merchant) || lookups >= MAX_MERCHANT_LOOKUPS || failures >= 3) return
      tried.add(merchant)
      lookups++
      try {
        const found = await getMerchant(client, transactionId)
        if (found) shops.set(merchant, found)
        failures = 0
      } catch {
        failures++
      }
    }
    const fields = new Set<string>()
    const accountIds: string[] = []

    for (const a of found.values()) {
      try {
        // account row
        const owner = a.kind === 'joint' ? 'Joint' : c.owner
        let { data: acct } = await admin
          .from('accounts')
          .select('id, currency, name, owner')
          .eq('household_id', c.household_id)
          .eq('source', 'monzo')
          .eq('external_account_id', a.id)
          .maybeSingle()
        const balance = parseBalance(await client.get('/balance', { account_id: a.id }))
        if (!acct) {
          const base = friendlyMonzoName(`Monzo - ${a.description}`, owner)
          const { data: clash } = await admin.from('accounts').select('id').eq('household_id', c.household_id).eq('name', base).maybeSingle()
          const { data: created, error } = await admin
            .from('accounts')
            .insert({
              household_id: c.household_id,
              name: clash ? `${base} (${a.id.slice(-4)})` : base,
              owner,
              type: 'cash',
              currency: balance.currency,
              provider: 'Monzo',
              source: 'monzo',
              external_account_id: a.id,
              connection_id: c.id,
            })
            .select('id, currency, name, owner')
            .single()
          if (error) throw new MonzoError(`Could not create account: ${error.message}`)
          acct = created
        }

        accountIds.push(acct!.id)
        // Tidy a name still made of Monzo's user ids; a name typed by the household is left alone.
        const stored = acct as { id: string; name?: string; owner?: string }
        const tidy = stored.name ? friendlyMonzoName(stored.name, stored.owner ?? owner) : undefined
        if (tidy && tidy !== stored.name) {
          const { error: renameErr } = await admin.from('accounts').update({ name: tidy }).eq('id', stored.id)
          if (renameErr) await admin.from('accounts').update({ name: `${tidy} (${a.id.slice(-4)})` }).eq('id', stored.id)
        }

        // balance snapshot: total_balance = account + pots
        const rate = await rateToGbp(admin, c.household_id, balance.currency)
        const { error: snapErr } = await admin.from('balance_snapshots').upsert(
          {
            household_id: c.household_id,
            account_id: acct!.id,
            as_of_date: new Date().toISOString().slice(0, 10),
            native_value: minorToDecimal(balance.totalBalance, balance.currency),
            fx_rate_to_gbp: rate,
            source: 'monzo',
          },
          { onConflict: 'account_id,as_of_date' },
        )
        if (snapErr) throw new MonzoError(`Could not save balance: ${snapErr.message}`)

        // transactions
        const resumeAt = c.sync_cursor ? new Date(c.sync_cursor).getTime() - OVERLAP_MS : new Date(a.created).getTime()
        const from = new Date(Math.max(resumeAt, HISTORY_START))
        const fetched = await fetchTransactions(client, a.id, from, to)
        if (fetched.saturatedWindows.length > 0) issues.push(`${a.description}: ${fetched.saturatedWindows.length} busy window(s) may be incomplete`)

        const kept = fetched.transactions.filter((t) => t.declineReason === null) // declined payments never moved money
        const ids = kept.map((t) => t.id)
        const existing = new Set<string>()
        for (let i = 0; i < ids.length; i += 200) {
          const { data } = await admin
            .from('transactions')
            .select('external_id')
            .eq('household_id', c.household_id)
            .eq('source', 'monzo')
            .in('external_id', ids.slice(i, i + 200))
          for (const r of data ?? []) existing.add(r.external_id)
        }
        for (const name of fetched.fields) fields.add(name)
        for (const t of kept) if (t.merchantId) await lookUp(t.merchantId, t.id)

        // Existing rows keep the person's category choices; only new rows are run through the rules.
        const base = (t: (typeof kept)[number]) => ({
          household_id: c.household_id,
          account_id: acct!.id,
          source: 'monzo',
          external_id: t.id,
          date: londonDate(t.created),
          amount: minorToDecimal(t.amountMinor, t.currency),
          currency: t.currency,
          description: t.description,
          merchant: t.merchantId,
          monzo_category: t.category,
          merchant_name: shops.get(t.merchantId ?? '')?.name ?? null,
          merchant_category: shops.get(t.merchantId ?? '')?.category ?? null,
          merchant_emoji: shops.get(t.merchantId ?? '')?.emoji ?? null,
          monzo_notes: t.notes || null,
        })
        const fresh = kept.filter((t) => !existing.has(t.id)).map((t) => ({ ...base(t), ...categorise({ description: t.description, merchant: t.merchantId, merchant_name: shops.get(t.merchantId ?? '')?.name ?? null, monzo_category: t.category }, rules) }))
        const seen = kept.filter((t) => existing.has(t.id)).map(base)
        for (const batch of [fresh, seen]) {
          for (let i = 0; i < batch.length; i += 500) {
            const { error } = await admin.from('transactions').upsert(batch.slice(i, i + 500), { onConflict: 'household_id,source,external_id' })
            if (error) throw new MonzoError(`Could not save transactions: ${error.message}`)
          }
        }
        txnCount += kept.length
      } catch (e) {
        allOk = false
        issues.push(`${a.description}: ${e instanceof MonzoError || e instanceof Error ? e.message : 'failed'}`)
      }
    }

    // Fill in shop details on transactions imported before they were looked up.
    if (accountIds.length > 0) {
      const { data: bare } = await admin
        .from('transactions')
        .select('external_id, merchant')
        .eq('household_id', c.household_id)
        .eq('source', 'monzo')
        .in('account_id', accountIds)
        .not('merchant', 'is', null)
        .is('merchant_name', null)
        .order('date', { ascending: false })
        .limit(1000)
      const waiting = new Set<string>()
      for (const r of bare ?? []) {
        await lookUp(r.merchant!, r.external_id)
        const shop = shops.get(r.merchant!)
        if (!shop) waiting.add(r.merchant!)
      }
      for (const merchant of new Set((bare ?? []).map((r) => r.merchant!))) {
        const shop = shops.get(merchant)
        if (!shop) continue
        await admin
          .from('transactions')
          .update({ merchant_name: shop.name, merchant_category: shop.category, merchant_emoji: shop.emoji })
          .eq('household_id', c.household_id)
          .eq('merchant', merchant)
          .is('merchant_name', null)
      }
      if (waiting.size > 0) notes.push(`${waiting.size} shop(s) have no name yet: sync again to look up more.`)
    }
    if (fields.size > 0) notes.push(`Fields Monzo sent on transactions (names only): ${[...fields].sort().join(', ')}`)

    if (allOk) await admin.from('connections').update({ sync_cursor: to.toISOString() }).eq('id', c.id)
    return await finish(allOk && issues.length === 0 ? 'ok' : 'partial', txnCount, { accounts: found.size, transactions: txnCount, notes }, issues.length ? issues.join('; ') : undefined)
  } catch (e) {
    // Messages from this function never contain tokens or secrets; anything else is reduced to a generic message.
    return await finish('error', 0, {}, e instanceof MonzoError ? e.message : 'Unexpected error during sync')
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
  let q = admin.from('connections').select('id, household_id, label, owner, sync_cursor').eq('provider', 'monzo').in('status', ['active', 'error'])
  if (caller.kind === 'member') q = q.eq('household_id', caller.householdId)
  if (body.connection_id) q = q.eq('id', body.connection_id)
  const { data: connections, error } = await q
  if (error) return json({ error: 'Could not list connections' }, 500)

  const results: Outcome[] = []
  for (const c of (connections ?? []) as ConnectionRow[]) results.push(await syncConnection(admin, c))
  return json({ results })
})
