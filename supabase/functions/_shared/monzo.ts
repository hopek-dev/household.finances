// Monzo API client: READ-ONLY for account data.
//
// Facts below come from https://docs.monzo.com (single-page reference), read on 2026-11-28:
//   - API base https://api.monzo.com; authorisation page https://auth.monzo.com/
//   - OAuth: authorisation code flow. POST /oauth2/token (form-encoded) with grant_type authorization_code or
//     refresh_token. Response keys: access_token, client_id, expires_in, refresh_token, token_type, user_id.
//     Only confidential clients get refresh tokens; refreshing invalidates the previous token and the response
//     carries a replacement refresh token.
//   - Until the owner approves access in the Monzo app, the token has no permissions (what an API call returns in
//     that state is NOT STATED in the docs, so any 401/403 is reported as "not authorised yet or expired").
//   - GET /accounts[?account_type=uk_retail|uk_retail_joint] -> { accounts: [{ id, description, created }] }
//   - GET /balance?account_id -> { balance, total_balance, currency, spend_today }, minor units
//   - GET /transactions?account_id&since&before&limit(<=100) -> { transactions: [...] }; amount in minor units,
//     negative = debit; merchant is an id string; ordering and cursor behaviour are NOT STATED, so this client
//     pages by time windows and splits any window that returns a full page.
//   - After the first 5 minutes of authentication only the last 90 days of transactions can be read.
//   - Money-moving or writing endpoints (pot deposit/withdraw, feed, attachments, webhooks, receipts, transaction PATCH)
//     are unreachable: the data client has only GET and an allow-list of read paths.
//
// No Deno or Node APIs are used, so Vitest tests this file directly.

export const MONZO_API_BASE = 'https://api.monzo.com'
export const MONZO_AUTH_BASE = 'https://auth.monzo.com/'

export const ALLOWED_GET_PATHS = ['/ping/whoami', '/accounts', '/balance', '/transactions'] as const
export type AllowedPath = (typeof ALLOWED_GET_PATHS)[number] | `/transactions/tx_${string}`
/** Retrieve one transaction (the only documented way to expand its merchant). */
const ONE_TRANSACTION = /^\/transactions\/tx_[0-9A-Za-z]{1,64}$/

export class MonzoError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'MonzoError'
  }
}

export function assertReadOnly(method: string, path: string): asserts path is AllowedPath {
  if (method.toUpperCase() !== 'GET') throw new MonzoError(`Blocked: Monzo data client only allows GET, not ${method}`)
  if (!(ALLOWED_GET_PATHS as readonly string[]).includes(path) && !ONE_TRANSACTION.test(path)) throw new MonzoError(`Blocked: ${path} is not an allow-listed read endpoint`)
}

// ----------------------------------------------------------------------- OAuth

export function buildAuthUrl(o: { clientId: string; redirectUri: string; state: string; authBase?: string }): string {
  const u = new URL(o.authBase ?? MONZO_AUTH_BASE)
  u.searchParams.set('client_id', o.clientId)
  u.searchParams.set('redirect_uri', o.redirectUri)
  u.searchParams.set('response_type', 'code')
  u.searchParams.set('state', o.state)
  return u.toString()
}

export interface TokenSet {
  accessToken: string
  /** Null for non-confidential clients, which Monzo issues no refresh token. */
  refreshToken: string | null
  expiresAt: Date
  userId: string
}

export function parseTokenResponse(json: unknown, now: Date = new Date()): TokenSet {
  if (typeof json !== 'object' || json === null) throw new MonzoError('Unexpected Monzo token response')
  const j = json as Record<string, unknown>
  if (typeof j.access_token !== 'string' || typeof j.expires_in !== 'number' || typeof j.user_id !== 'string') {
    throw new MonzoError('Unexpected Monzo token response: missing access_token, expires_in or user_id')
  }
  return {
    accessToken: j.access_token,
    refreshToken: typeof j.refresh_token === 'string' ? j.refresh_token : null,
    expiresAt: new Date(now.getTime() + j.expires_in * 1000),
    userId: j.user_id,
  }
}

interface TokenCall {
  clientId: string
  clientSecret: string
  apiBase?: string
  fetchImpl?: typeof fetch
  now?: Date
}

/** The only POST this module can make: the OAuth token endpoint, for the two documented grant types. */
async function postToken(c: TokenCall, form: Record<string, string>): Promise<TokenSet> {
  if (form.grant_type !== 'authorization_code' && form.grant_type !== 'refresh_token') throw new MonzoError('Blocked: unsupported grant type')
  const res = await (c.fetchImpl ?? fetch)((c.apiBase ?? MONZO_API_BASE) + '/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ ...form, client_id: c.clientId, client_secret: c.clientSecret }).toString(),
    redirect: 'error',
  })
  if (!res.ok) throw new MonzoError(`Monzo token request failed (HTTP ${res.status})`, res.status)
  return parseTokenResponse(await res.json(), c.now)
}

export const exchangeCode = (c: TokenCall & { code: string; redirectUri: string }) =>
  postToken(c, { grant_type: 'authorization_code', code: c.code, redirect_uri: c.redirectUri })

export const refreshTokens = (c: TokenCall & { refreshToken: string }) =>
  postToken(c, { grant_type: 'refresh_token', refresh_token: c.refreshToken })

// ----------------------------------------------------------------- data client

export interface MonzoClientOptions {
  accessToken: string
  /** For tests and local mocks only. */
  baseUrl?: string
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  /** Minimum gap between requests. The docs give no numeric rate limit, so be gentle. */
  minIntervalMs?: number
  now?: () => number
}

export interface MonzoClient {
  get(path: AllowedPath, query?: Record<string, string>): Promise<unknown>
}

export function createMonzoClient(o: MonzoClientOptions): MonzoClient {
  const base = o.baseUrl ?? MONZO_API_BASE
  const doFetch = o.fetchImpl ?? fetch
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const now = o.now ?? Date.now
  const gap = o.minIntervalMs ?? 250
  let last = -Infinity

  return {
    async get(path, query) {
      assertReadOnly('GET', path)
      const wait = last + gap - now()
      if (wait > 0) await sleep(wait)
      last = now()
      const qs = query && Object.keys(query).length > 0 ? '?' + new URLSearchParams(query).toString() : ''
      const res = await doFetch(base + path + qs, {
        method: 'GET',
        headers: { Authorization: `Bearer ${o.accessToken}`, Accept: 'application/json' },
        redirect: 'error',
      })
      if (res.status === 429) throw new MonzoError('Monzo rate limit reached; will retry on the next sync', 429)
      if (res.status === 401 || res.status === 403) {
        throw new MonzoError('Monzo has not authorised this connection yet, or the token expired. Approve access in the Monzo app, or reconnect.', res.status)
      }
      if (!res.ok) throw new MonzoError(`Monzo ${path} failed (HTTP ${res.status})`, res.status)
      return res.json()
    },
  }
}

// ---------------------------------------------------------------------- shapes

export interface MonzoAccount {
  id: string
  description: string
  created: string
  /** Set by which account_type filter returned it. */
  kind: 'current' | 'joint'
}

export interface MonzoBalance {
  /** Minor units. */
  balance: number
  /** Account balance plus all pots, minor units. */
  totalBalance: number
  currency: string
}

export interface MonzoTransaction {
  id: string
  created: string
  amountMinor: number
  currency: string
  description: string
  merchantId: string | null
  category: string | null
  notes: string
  /** Empty string when authorised but not yet complete. */
  settled: string
  isLoad: boolean
  declineReason: string | null
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const reqStr = (o: Record<string, unknown>, k: string, w: string) => {
  if (typeof o[k] !== 'string') throw new MonzoError(`Unexpected Monzo response: ${w}.${k} is not a string`)
  return o[k] as string
}
const reqInt = (o: Record<string, unknown>, k: string, w: string) => {
  const v = o[k]
  if (typeof v !== 'number' || !Number.isInteger(v)) throw new MonzoError(`Unexpected Monzo response: ${w}.${k} is not an integer`)
  return v
}

export function parseAccounts(json: unknown, kind: MonzoAccount['kind']): MonzoAccount[] {
  if (!isObj(json) || !Array.isArray(json.accounts)) throw new MonzoError('Unexpected Monzo response: accounts is not a list')
  return json.accounts.map((a, i) => {
    if (!isObj(a)) throw new MonzoError(`Unexpected Monzo response: accounts[${i}] is not an object`)
    return { id: reqStr(a, 'id', `accounts[${i}]`), description: reqStr(a, 'description', `accounts[${i}]`), created: reqStr(a, 'created', `accounts[${i}]`), kind }
  })
}

export function parseBalance(json: unknown): MonzoBalance {
  if (!isObj(json)) throw new MonzoError('Unexpected Monzo response: balance is not an object')
  return { balance: reqInt(json, 'balance', 'balance'), totalBalance: reqInt(json, 'total_balance', 'balance'), currency: reqStr(json, 'currency', 'balance') }
}

export function parseTransactions(json: unknown): MonzoTransaction[] {
  if (!isObj(json) || !Array.isArray(json.transactions)) throw new MonzoError('Unexpected Monzo response: transactions is not a list')
  return json.transactions.map((t, i) => {
    if (!isObj(t)) throw new MonzoError(`Unexpected Monzo response: transactions[${i}] is not an object`)
    const w = `transactions[${i}]`
    return {
      id: reqStr(t, 'id', w),
      created: reqStr(t, 'created', w),
      amountMinor: reqInt(t, 'amount', w),
      currency: reqStr(t, 'currency', w),
      description: typeof t.description === 'string' ? t.description : '',
      merchantId: typeof t.merchant === 'string' && t.merchant !== '' ? t.merchant : null,
      category: typeof t.category === 'string' ? t.category : null,
      notes: typeof t.notes === 'string' ? t.notes : '',
      settled: typeof t.settled === 'string' ? t.settled : '',
      isLoad: t.is_load === true,
      declineReason: typeof t.decline_reason === 'string' ? t.decline_reason : null,
    }
  })
}

export interface MonzoMerchant {
  name: string
  category: string | null
  emoji: string | null
}

/** The expanded merchant of GET /transactions/{id}?expand[]=merchant, or null when it has none. */
export function parseMerchant(json: unknown): MonzoMerchant | null {
  if (!isObj(json) || !isObj(json.transaction)) throw new MonzoError('Unexpected Monzo response: transaction is missing')
  const m = json.transaction.merchant
  if (!isObj(m) || typeof m.name !== 'string' || m.name.trim() === '') return null
  const text = (v: unknown) => (typeof v === 'string' && v !== '' ? v : null)
  return { name: m.name.trim(), category: text(m.category), emoji: text(m.emoji) }
}

export const getMerchant = async (client: MonzoClient, transactionId: string) =>
  parseMerchant(await client.get(`/transactions/tx_${transactionId.replace(/^tx_/, '')}`, { 'expand[]': 'merchant' }))

/** The names (never the values) of the fields on a raw transaction list, including those inside `counterparty`. */
export function fieldNames(json: unknown): string[] {
  const names = new Set<string>()
  if (isObj(json) && Array.isArray(json.transactions)) {
    for (const t of json.transactions) {
      if (!isObj(t)) continue
      for (const key of Object.keys(t)) names.add(key)
      if (isObj(t.counterparty)) for (const key of Object.keys(t.counterparty)) names.add(`counterparty.${key}`)
    }
  }
  return [...names].filter((n) => /^[A-Za-z0-9_.]{1,60}$/.test(n)).sort()
}

// ---------------------------------------------------------------- conversions

const TWO_DECIMALS = new Set(['GBP', 'EUR', 'USD'])

/** Minor units to a decimal string, e.g. -510 GBP -> "-5.10". Only 2-decimal currencies are known from the docs. */
export function minorToDecimal(minor: number, currency: string): string {
  if (!TWO_DECIMALS.has(currency)) throw new MonzoError(`Unsupported currency ${currency}: minor-unit scale is not stated in the docs`)
  const neg = minor < 0
  const abs = Math.abs(minor)
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`
  return neg ? `-${s}` : s
}

/** The calendar date in London for an RFC 3339 instant, YYYY-MM-DD (budget months follow UK time). */
export function londonDate(rfc3339: string): string {
  const d = new Date(rfc3339)
  if (Number.isNaN(d.getTime())) throw new MonzoError(`Unexpected Monzo timestamp: ${rfc3339}`)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

// ------------------------------------------------------------ transaction paging

export interface FetchedTransactions {
  /** Field names seen on the raw responses. */
  fields: string[]
  transactions: MonzoTransaction[]
  /** Windows that still returned a full page at the smallest size (possible gap). */
  saturatedWindows: string[]
}

const PAGE = 100
const MIN_WINDOW_MS = 60 * 60 * 1000

/**
 * Fetches every transaction in [from, to) without relying on ordering or cursors, which the docs do not
 * state: a window that returns a full page is split in two and re-fetched until each part fits.
 */
export async function fetchTransactions(
  client: MonzoClient,
  accountId: string,
  from: Date,
  to: Date,
  firstWindowMs = 30 * 24 * 60 * 60 * 1000,
): Promise<FetchedTransactions> {
  const byId = new Map<string, MonzoTransaction>()
  const saturatedWindows: string[] = []
  const seenFields = new Set<string>()

  async function window(start: number, end: number): Promise<void> {
    const raw = await client.get('/transactions', {
      account_id: accountId,
      since: new Date(start).toISOString(),
      before: new Date(end).toISOString(),
      limit: String(PAGE),
    })
    for (const name of fieldNames(raw)) seenFields.add(name)
    const page = parseTransactions(raw)
    if (page.length >= PAGE && end - start > MIN_WINDOW_MS) {
      const mid = start + Math.floor((end - start) / 2)
      await window(start, mid)
      await window(mid, end)
      return
    }
    if (page.length >= PAGE) saturatedWindows.push(`${new Date(start).toISOString()}..${new Date(end).toISOString()}`)
    for (const t of page) byId.set(t.id, t)
  }

  for (let s = from.getTime(); s < to.getTime(); s += firstWindowMs) await window(s, Math.min(s + firstWindowMs, to.getTime()))
  return { transactions: [...byId.values()], saturatedWindows, fields: [...seenFields] }
}
