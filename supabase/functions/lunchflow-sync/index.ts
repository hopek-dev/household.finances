// Syncs Lunch Flow: lists the accounts and their balances, and for each card or cash account linked to an app account saves
// the balance and imports posted transactions. An account matched to a loan adds its newer lines to the loan ledger, plus one
// replaceable "accrued, not yet posted" line that meets the servicer's balance. READ-ONLY toward Lunch Flow. Callable by a signed-in member or the scheduler.
// The key is the function secret LUNCHFLOW_API_KEY. It is one key for one Lunch Flow login, so the function only runs
// when the project holds exactly one household.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { adminClient, authenticate, cors, json, rateToGbp } from '../_shared/auth.ts'
import { alreadyStored, isCardPayment, MATCH_DAYS } from '../_shared/cardMatch.ts'
import { categorise, type RuleRow } from '../_shared/categorise.ts'
import { ACCRUED_DESCRIPTION, accruedGap, ledgerLinesFromFeed } from '../_shared/loanFeed.ts'
import { createLunchFlowClient, LunchFlowError, parseAccounts, parseBalance, parseTransactions, storedBalance, type LunchFlowTxn } from '../_shared/lunchflow.ts'

/** Nothing before 2026 is imported (the app ignores it). */
const HISTORY_START = '2026-01-01'
const LABEL = 'Lunch Flow'

interface Feed {
  id: string
  external_id: string
  name: string
  account_id: string | null
  loan_id: string | null
}
interface Account {
  id: string
  source: string
  external_account_id: string | null
  currency: string
  type: string
}
type Client = ReturnType<typeof createLunchFlowClient>

const need = <T>(r: { data: T; error: { message: string } | null }, doing: string): T => {
  if (r.error) throw new LunchFlowError(`${doing}: ${r.error.message}`)
  return r.data
}

/** An account takes its balance from Lunch Flow only while a card is linked to it. */
async function markAccounts(admin: SupabaseClient, householdId: string, feeds: Feed[]) {
  const linked = new Map(feeds.filter((f) => f.account_id).map((f) => [f.account_id!, f.external_id]))
  const marked = need(
    await admin.from('accounts').select('id, external_account_id').eq('household_id', householdId).eq('source', 'lunchflow'),
    'Could not read accounts',
  ) as { id: string; external_account_id: string | null }[]
  for (const a of marked) {
    if (linked.get(a.id) === a.external_account_id) continue
    need(await admin.from('accounts').update({ source: 'manual', external_account_id: null }).eq('id', a.id), 'Could not unlink an account')
  }
}

async function syncCard(admin: SupabaseClient, client: Client, householdId: string, connectionId: string, feed: Feed, currency: string, rules: RuleRow[]): Promise<{ added: number; matched: number }> {
  const account = need(
    await admin.from('accounts').select('id, source, external_account_id, currency, type').eq('household_id', householdId).eq('id', feed.account_id!).single(),
    'Could not read the linked account',
  ) as Account
  if (account.source !== 'manual' && account.source !== 'lunchflow') throw new LunchFlowError('The linked account is fed by another connection: link this card to a different one')
  if (account.currency.trim() !== currency) throw new LunchFlowError(`The linked account is in ${account.currency.trim()} but the card is in ${currency}`)
  need(
    await admin.from('accounts').update({ source: 'lunchflow', external_account_id: feed.external_id, connection_id: connectionId }).eq('id', account.id),
    'Could not mark the account as synced',
  )

  // ---- balance: the amount owed for a card or other liability, the amount held for cash
  const balance = parseBalance(await client.get(`/accounts/${feed.external_id}/balance`))
  need(
    await admin.from('balance_snapshots').upsert(
      {
        household_id: householdId,
        account_id: account.id,
        as_of_date: new Date().toISOString().slice(0, 10),
        native_value: storedBalance(account.type, balance.amount),
        fx_rate_to_gbp: await rateToGbp(admin, householdId, balance.currency),
        source: 'lunchflow',
      },
      { onConflict: 'account_id,as_of_date' },
    ),
    'Could not save the balance',
  )

  // ---- transactions
  const txns = parseTransactions(await client.get(`/accounts/${feed.external_id}/transactions`, { from: HISTORY_START })).filter((t) => t.date >= HISTORY_START)
  if (txns.length === 0) return { added: 0, matched: 0 }
  const externalId = (t: LunchFlowTxn) => `${feed.external_id}:${t.id}`
  const ids = txns.map(externalId)
  const existing = new Set<string>()
  for (let i = 0; i < ids.length; i += 100) {
    const found = need(
      await admin.from('transactions').select('external_id').eq('household_id', householdId).eq('source', 'lunchflow').in('external_id', ids.slice(i, i + 100)),
      'Could not read stored transactions',
    ) as { external_id: string }[]
    for (const r of found) existing.add(r.external_id)
  }

  // What this account already holds by another route (CSV uploads, or an earlier connection with other ids).
  const earliest = txns.reduce((m, t) => (t.date < m ? t.date : m), txns[0]!.date)
  const since = new Date(Date.parse(earliest) - MATCH_DAYS * 86_400_000).toISOString().slice(0, 10)
  const incomingIds = new Set(ids)
  const stored: { date: string; amount: number; description: string | null; merchant_name: string | null }[] = []
  for (let offset = 0; ; offset += 1000) {
    const page = need(
      await admin.from('transactions').select('source, external_id, date, amount, description, merchant_name').eq('account_id', account.id).gte('date', since).order('id').range(offset, offset + 999),
      'Could not read stored transactions',
    ) as { source: string; external_id: string; date: string; amount: number; description: string | null; merchant_name: string | null }[]
    for (const r of page) if (r.source !== 'lunchflow' || !incomingIds.has(r.external_id)) stored.push({ ...r, amount: Number(r.amount) })
    if (page.length < 1000) break
  }

  const row = (t: LunchFlowTxn) => ({
    household_id: householdId,
    account_id: account.id,
    source: 'lunchflow',
    external_id: externalId(t),
    date: t.date,
    amount: t.amount,
    currency: t.currency,
    description: t.description ?? t.merchant,
    merchant_name: t.merchant,
  })
  const unknown = txns.filter((t) => !existing.has(externalId(t)))
  const covered = alreadyStored(unknown.map(row), stored)
  const fresh = unknown
    .filter((_, i) => !covered.has(i))
    .map((t) => {
      const base = row(t)
      const c = categorise({ description: base.description, merchant: null, merchant_name: base.merchant_name, monzo_category: null }, rules)
      return { ...base, category_id: c.category_id, is_transfer: c.is_transfer || (c.rule_id === null && isCardPayment(base)) }
    })
  // Rows already imported are refreshed without touching their category.
  const seen = txns.filter((t) => existing.has(externalId(t))).map(row)
  for (const batch of [fresh, seen]) {
    for (let i = 0; i < batch.length; i += 500) {
      need(await admin.from('transactions').upsert(batch.slice(i, i + 500), { onConflict: 'household_id,source,external_id' }), 'Could not save transactions')
    }
  }
  return { added: fresh.length, matched: covered.size }
}

async function sync(admin: SupabaseClient, apiKey: string, householdId: string) {
  let connection = need(
    await admin.from('connections').select('id').eq('household_id', householdId).eq('label', LABEL).maybeSingle(),
    'Could not read connections (run migration 20260101000014_card_feeds.sql)',
  ) as { id: string } | null
  connection ??= need(
    await admin.from('connections').insert({ household_id: householdId, provider: 'lunchflow', label: LABEL, owner: 'Joint' }).select('id').single(),
    'Could not create the connection (run migration 20260101000014_card_feeds.sql)',
  ) as { id: string }
  const connectionId = connection.id

  const since = new Date(Date.now() - 5 * 60 * 1000).toISOString()
  const running = need(await admin.from('sync_runs').select('id').eq('connection_id', connectionId).eq('status', 'running').gt('started_at', since).limit(1), 'Could not read sync runs') as unknown[]
  if (running.length > 0) return { status: 'partial' as const, cards: [], message: 'A sync is already running' }
  const run = need(await admin.from('sync_runs').insert({ household_id: householdId, provider: 'lunchflow', connection_id: connectionId }).select('id').single(), 'Could not start the sync') as { id: string }

  const cards: { name: string; linked: boolean; added: number; matched: number; message?: string }[] = []
  const issues: string[] = []
  let status: 'ok' | 'partial' | 'error' = 'ok'
  let rows = 0
  try {
    const client = createLunchFlowClient({ apiKey })
    const accounts = parseAccounts(await client.get('/accounts'))
    const currencies = new Map<string, string>()
    const balances = new Map<string, number>()
    for (const a of accounts) {
      try {
        const balance = parseBalance(await client.get(`/accounts/${a.id}/balance`))
        currencies.set(a.id, balance.currency)
        balances.set(a.id, balance.amount)
      } catch (e) {
        issues.push(`${a.name}: ${e instanceof Error ? e.message : 'no balance'}`)
      }
      // account_id is left alone: the household chooses it in the app.
      need(
        await admin.from('card_feeds').upsert(
          {
            household_id: householdId,
            connection_id: connectionId,
            external_id: a.id,
            name: a.name,
            institution: a.institution,
            status: a.status,
            ...(balances.has(a.id) ? { currency: currencies.get(a.id), balance: balances.get(a.id), balance_at: new Date().toISOString() } : {}),
          },
          { onConflict: 'household_id,external_id' },
        ),
        'Could not save the card list (run migration 20260101000015_loan_feed_check.sql)',
      )
    }
    const feeds = need(await admin.from('card_feeds').select('id, external_id, name, account_id, loan_id').eq('household_id', householdId), 'Could not read the card list') as Feed[]
    const present = new Set(accounts.map((a) => a.id))
    for (const f of feeds) {
      if (!present.has(f.external_id)) need(await admin.from('card_feeds').update({ status: 'GONE' }).eq('id', f.id), 'Could not update the card list')
    }
    await markAccounts(admin, householdId, feeds)

    const rules = need(await admin.from('category_rules').select('*').eq('household_id', householdId), 'Could not read the rules') as RuleRow[]
    for (const f of feeds.filter((x) => present.has(x.external_id))) {
      const a = accounts.find((x) => x.id === f.external_id)!
      if (a.status && a.status !== 'ACTIVE') issues.push(`${a.name}: Lunch Flow reports ${a.status}. Renew the connection in Lunch Flow.`)
      if (f.loan_id) {
        // A loan: its feed adds lines to the loan ledger, and notes how recent the lines are so a feed that has stopped is not trusted.
        try {
          const lines = parseTransactions(await client.get(`/accounts/${f.external_id}/transactions`))
          const latest = lines.reduce((m, t) => (t.date > m ? t.date : m), '')
          const loan = need(await admin.from('loans').select('id, currency, opening_balance').eq('household_id', householdId).eq('id', f.loan_id).single(), 'Could not read the loan') as { id: string; currency: string; opening_balance: number }
          if (loan.currency.trim() !== (currencies.get(f.external_id) ?? loan.currency.trim())) throw new LunchFlowError(`The loan is in ${loan.currency.trim()} but the account is in another currency`)
          const ledger = need(await admin.from('loan_transactions').select('date, description, principal, interest, fees').eq('loan_id', loan.id).limit(20000), 'Could not read the loan ledger') as { date: string; description: string; principal: number; interest: number; fees: number }[]
          const fresh = ledgerLinesFromFeed(
            lines.map((t) => ({ id: t.id, date: t.date, amount: t.amount, description: t.description, merchant: t.merchant })),
            ledger.map((l) => ({ date: l.date, description: l.description, principal: Number(l.principal), interest: Number(l.interest), fees: Number(l.fees) })),
            f.external_id,
          )
          for (let i = 0; i < fresh.length; i += 200) {
            need(await admin.from('loan_transactions').upsert(fresh.slice(i, i + 200).map((l) => ({ ...l, household_id: householdId, loan_id: loan.id })), { onConflict: 'loan_id,external_id', ignoreDuplicates: true }), 'Could not add loan lines (run migration 20260101000019_loan_feed_lines.sql)')
          }
          // One stand-in line for interest accrued since the last posting, so the ledger meets the servicer's balance. It is
          // replaced at every sync and never counts as a posting.
          const accruedId = `${f.external_id}:accrued`
          need(await admin.from('loan_transactions').delete().eq('loan_id', loan.id).eq('external_id', accruedId), 'Could not refresh the accrued interest line')
          const reported = balances.get(f.external_id)
          if (reported !== undefined) {
            const gap = accruedGap(
              [...ledger.map((l) => ({ date: l.date, description: l.description, principal: Number(l.principal), interest: Number(l.interest), fees: Number(l.fees) })), ...fresh],
              Number(loan.opening_balance),
              -reported,
            )
            if (gap !== null) {
              need(
                await admin.from('loan_transactions').insert({ household_id: householdId, loan_id: loan.id, external_id: accruedId, date: new Date().toISOString().slice(0, 10), description: ACCRUED_DESCRIPTION, principal: 0, interest: gap, fees: 0, occurrence: 1, estimated: true }),
                'Could not add the accrued interest line',
              )
            }
          }
          rows += fresh.length
          cards.push({ name: a.name, linked: true, added: fresh.length, matched: 0 })
          need(await admin.from('card_feeds').update({ feed_latest: latest || null, last_synced_at: new Date().toISOString() }).eq('id', f.id), 'Could not update the loan check')
        } catch (e) {
          issues.push(`${a.name}: ${e instanceof Error ? e.message : 'failed'}`)
        }
        continue
      }
      if (!f.account_id) {
        cards.push({ name: a.name, linked: false, added: 0, matched: 0 })
        continue
      }
      try {
        const done = await syncCard(admin, client, householdId, connectionId, f, currencies.get(f.external_id) ?? '', rules)
        need(await admin.from('card_feeds').update({ last_synced_at: new Date().toISOString() }).eq('id', f.id), 'Could not update the card list')
        rows += done.added
        cards.push({ name: a.name, linked: true, ...done })
      } catch (e) {
        const message = e instanceof Error ? e.message : 'failed'
        issues.push(`${a.name}: ${message}`)
        cards.push({ name: a.name, linked: true, added: 0, matched: 0, message })
      }
    }
    if (issues.length > 0) status = 'partial'
  } catch (e) {
    // Messages raised here never contain the key; anything else is reduced to a generic message.
    status = 'error'
    issues.push(e instanceof LunchFlowError ? e.message : 'Unexpected error during sync')
  }

  const message = issues.length > 0 ? issues.join('; ') : null
  const now = new Date().toISOString()
  await admin.from('sync_runs').update({ status, rows, error: message, finished_at: now }).eq('id', run.id)
  await admin
    .from('connections')
    .update(status === 'error' ? { status: 'error', last_error: message } : { status: 'active', last_error: message, last_synced_at: now })
    .eq('id', connectionId)
  await admin.from('audit_log').insert({ household_id: householdId, action: 'SYNC', table_name: 'connections', row_id: connectionId, new_data: { provider: 'lunchflow', status, rows, message } })
  return { status, cards, ...(message ? { message } : {}) }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  const admin = adminClient()
  if (!admin) return json({ error: 'Function is not configured' }, 500)
  const caller = await authenticate(req, admin)
  if (caller instanceof Response) return caller

  const apiKey = Deno.env.get('LUNCHFLOW_API_KEY')
  if (!apiKey) return json({ status: 'error', cards: [], message: 'Lunch Flow is not set up: add LUNCHFLOW_API_KEY to .env and run npm run connect' })

  const { data: households, error } = await admin.from('households').select('id').limit(2)
  if (error || !households || households.length !== 1) return json({ error: 'Lunch Flow needs a project with exactly one household' }, 409)
  const householdId = households[0]!.id as string
  if (caller.kind === 'member' && caller.householdId !== householdId) return json({ error: 'Not a household member' }, 403)

  try {
    return json(await sync(admin, apiKey, householdId))
  } catch (e) {
    return json({ status: 'error', cards: [], message: e instanceof LunchFlowError ? e.message : 'Unexpected error during sync' })
  }
})
