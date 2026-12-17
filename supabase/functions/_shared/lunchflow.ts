// Lunch Flow Personal API client: READ-ONLY by construction.
//
// Facts below come from https://lunchflow.app/docs/api/personal-api-overview and
// .../personal-api/getAccountTransactions, and from this household's own responses, read on 2026-11-29:
//   - Key in the x-api-key header. The documented base https://lunchflow.app/api/v1 answers 308 to the www host, which is
//     used directly here: redirects are refused so that the key is never forwarded anywhere
//   - GET /accounts                     -> { accounts: [{ id, name, institution_name, provider, status, ... }], total }
//   - GET /accounts/:id/transactions    -> { transactions: [{ id, accountId, amount, currency, date, merchant, description, isPending }], total }
//     Query: from / to (YYYY-MM-DD, inclusive); include_pending defaults to false
//   - GET /accounts/:id/balance         -> { balance: { amount, currency } }
//   - Card charges have negative amounts; a card's balance is negative while money is owed (observed, not documented)
// Pagination, rate limits and error bodies are not documented.
//
// No Deno or Node APIs are used, so Vitest tests this file directly.

export const LUNCHFLOW_BASE_URL = 'https://www.lunchflow.app/api/v1'

const ALLOWED_PATHS = [/^\/accounts$/, /^\/accounts\/\d+\/transactions$/, /^\/accounts\/\d+\/balance$/]

export class LunchFlowError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'LunchFlowError'
  }
}

/** Throws unless this is a GET to an allow-listed path. Exported so tests can pin the rule. */
export function assertReadOnly(method: string, path: string): void {
  if (method.toUpperCase() !== 'GET') throw new LunchFlowError(`Blocked: the Lunch Flow client only allows GET, not ${method}`)
  if (!ALLOWED_PATHS.some((p) => p.test(path))) throw new LunchFlowError(`Blocked: ${path} is not an allow-listed read endpoint`)
}

export function createLunchFlowClient(opts: { apiKey: string; fetchImpl?: typeof fetch }) {
  const doFetch = opts.fetchImpl ?? fetch
  return {
    async get(path: string, query?: Record<string, string>): Promise<unknown> {
      assertReadOnly('GET', path)
      const qs = query ? `?${new URLSearchParams(query).toString()}` : ''
      const res = await doFetch(`${LUNCHFLOW_BASE_URL}${path}${qs}`, { method: 'GET', headers: { 'x-api-key': opts.apiKey }, redirect: 'error' }).catch(() => {
        throw new LunchFlowError('Lunch Flow could not be reached')
      })
      // The body of a failure is not repeated: its format is undocumented and it must never carry the key onward.
      if (!res.ok) {
        const hint = res.status === 401 || res.status === 403 ? ': check LUNCHFLOW_API_KEY and your Lunch Flow subscription' : ''
        throw new LunchFlowError(`Lunch Flow answered ${res.status}${hint}`, res.status)
      }
      return await res.json()
    },
  }
}

export interface LunchFlowAccount {
  id: string
  name: string
  institution: string | null
  status: string | null
}

export interface LunchFlowTxn {
  id: string
  date: string
  /** Negative = money out, the same convention as every other transaction. */
  amount: number
  currency: string
  merchant: string | null
  description: string | null
}

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const list = (body: unknown, key: string): unknown[] => {
  const v = record(body)[key]
  if (!Array.isArray(v)) throw new LunchFlowError(`Lunch Flow's reply has no "${key}" list`)
  return v
}

export function parseAccounts(body: unknown): LunchFlowAccount[] {
  return list(body, 'accounts').map((raw) => {
    const a = record(raw)
    if (typeof a.id !== 'number' || !text(a.name)) throw new LunchFlowError('Lunch Flow returned an account without an id and name')
    return { id: String(a.id), name: text(a.name)!, institution: text(a.institution_name), status: text(a.status) }
  })
}

/** Posted transactions only. Anything malformed stops the sync instead of being half-imported. */
export function parseTransactions(body: unknown): LunchFlowTxn[] {
  return list(body, 'transactions')
    .map(record)
    .filter((t) => t.isPending !== true)
    .map((t) => {
      const id = text(t.id)
      const date = text(t.date)
      const currency = text(t.currency)
      if (!id || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || typeof t.amount !== 'number' || !Number.isFinite(t.amount) || !currency) {
        throw new LunchFlowError('Lunch Flow returned a transaction without an id, date, amount and currency')
      }
      return { id, date, amount: t.amount, currency, merchant: text(t.merchant), description: text(t.description) }
    })
}

export function parseBalance(body: unknown): { amount: number; currency: string } {
  const b = record(record(body).balance)
  const currency = text(b.currency)
  if (typeof b.amount !== 'number' || !Number.isFinite(b.amount) || !currency) throw new LunchFlowError('Lunch Flow returned no balance')
  return { amount: b.amount, currency }
}

/**
 * The balance the app stores for an account fed by Lunch Flow. A card or other liability is kept as the amount owed
 * (Lunch Flow reports it negative); anything else, such as a Wise balance, as the amount held (reported positive).
 */
export function storedBalance(accountType: string, reported: number): number {
  const value = accountType === 'liability' ? -reported : reported
  return value === 0 ? 0 : value
}

