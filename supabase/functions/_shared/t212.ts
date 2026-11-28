// Trading 212 public API client: READ-ONLY by construction.
//
// Facts below come from https://docs.trading212.com/api (beta, v0), read on 2026-11-28:
//   - Base URLs: https://live.trading212.com/api/v0 and https://demo.trading212.com/api/v0
//   - Auth: HTTP Basic, API key as username and API secret as password
//   - GET /equity/account/summary  (limit 1 request / 5 s)  -> { id, currency, totalValue, cash{...}, investments{...} }
//   - GET /equity/positions        (limit 1 request / 1 s)  -> list of positions
//   - Rate-limit headers: x-ratelimit-limit | -period | -remaining | -reset (unix time) | -used
// Order placement and cancellation are POST/DELETE endpoints. They are unreachable here: the client
// has no way to choose a method, only two GET paths are allow-listed, and redirects are refused.
//
// No Deno or Node APIs are used, so Vitest tests this file directly.

export type T212Environment = 'live' | 'demo'

export const T212_BASE_URLS: Record<T212Environment, string> = {
  live: 'https://live.trading212.com/api/v0',
  demo: 'https://demo.trading212.com/api/v0',
}

/** The only paths this app ever requests. */
export const ALLOWED_GET_PATHS = ['/equity/account/summary', '/equity/positions'] as const
export type AllowedPath = (typeof ALLOWED_GET_PATHS)[number]

/** Documented minimum gap between calls to each endpoint (per account). */
const MIN_INTERVAL_MS: Record<AllowedPath, number> = {
  '/equity/account/summary': 5_000,
  '/equity/positions': 1_000,
}

export class T212Error extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** Unix seconds from x-ratelimit-reset when the call was rate limited. */
    readonly retryAtUnix?: number,
  ) {
    super(message)
    this.name = 'T212Error'
  }
}

/** Throws unless this is a GET to an allow-listed path. Exported so tests can pin the rule. */
export function assertReadOnly(method: string, path: string): asserts path is AllowedPath {
  if (method.toUpperCase() !== 'GET') throw new T212Error(`Blocked: Trading 212 client only allows GET, not ${method}`)
  if (!(ALLOWED_GET_PATHS as readonly string[]).includes(path)) throw new T212Error(`Blocked: ${path} is not an allow-listed read endpoint`)
}

export interface T212ClientOptions {
  apiKey: string
  apiSecret: string
  environment: T212Environment
  /** For tests and local mocks only; never set from user input. */
  baseUrl?: string
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

export interface T212Client {
  get(path: AllowedPath, query?: Record<string, string>): Promise<unknown>
}

export function createT212Client(opts: T212ClientOptions): T212Client {
  const base = opts.baseUrl ?? T212_BASE_URLS[opts.environment]
  const doFetch = opts.fetchImpl ?? fetch
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const now = opts.now ?? Date.now
  const auth = 'Basic ' + btoa(`${opts.apiKey}:${opts.apiSecret}`)
  const lastCall = new Map<AllowedPath, number>()

  return {
    async get(path, query) {
      assertReadOnly('GET', path)
      const wait = (lastCall.get(path) ?? -Infinity) + MIN_INTERVAL_MS[path] - now()
      if (wait > 0) await sleep(wait)
      lastCall.set(path, now())

      const qs = query && Object.keys(query).length > 0 ? '?' + new URLSearchParams(query).toString() : ''
      const res = await doFetch(base + path + qs, {
        method: 'GET',
        headers: { Authorization: auth, Accept: 'application/json' },
        redirect: 'error', // never forward credentials to another host
      })

      if (res.status === 429) {
        const reset = Number(res.headers.get('x-ratelimit-reset'))
        throw new T212Error(`Rate limited by Trading 212 on ${path}`, 429, Number.isFinite(reset) && reset > 0 ? reset : undefined)
      }
      if (res.status === 401) throw new T212Error('Trading 212 rejected the API key (401)', 401)
      if (res.status === 403) throw new T212Error(`Trading 212 key is missing a permission for ${path} (403)`, 403)
      if (!res.ok) throw new T212Error(`Trading 212 ${path} failed with HTTP ${res.status}`, res.status)
      return res.json()
    },
  }
}

// --------------------------------------------------------------------- shapes

export interface AccountSummary {
  /** Primary trading account number, as shown in the Trading 212 app. */
  id: number
  /** ISO 4217 code of the primary account currency. */
  currency: string
  totalValue: number
  cash: { availableToTrade: number; inPies: number; reservedForOrders: number }
  investments: { currentValue: number; realizedProfitLoss: number; totalCost: number; unrealizedProfitLoss: number }
}

export interface Position {
  ticker: string
  isin: string
  name: string
  instrumentCurrency: string
  quantity: number
  averagePricePaid: number
  currentPrice: number
  createdAt: string
  walletCurrency: string
  currentValue: number
  totalCost: number
  unrealizedProfitLoss: number
  fxImpact: number | null
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function num(o: Record<string, unknown>, k: string, where: string): number {
  const v = o[k]
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new T212Error(`Unexpected Trading 212 response: ${where}.${k} is not a number`)
  return v
}
function str(o: Record<string, unknown>, k: string, where: string): string {
  const v = o[k]
  if (typeof v !== 'string') throw new T212Error(`Unexpected Trading 212 response: ${where}.${k} is not a string`)
  return v
}
function obj(o: Record<string, unknown>, k: string, where: string): Record<string, unknown> {
  const v = o[k]
  if (!isObj(v)) throw new T212Error(`Unexpected Trading 212 response: ${where}.${k} is missing`)
  return v
}

/** Validates the documented AccountSummary fields; refuses anything it does not recognise rather than guessing. */
export function parseAccountSummary(json: unknown): AccountSummary {
  if (!isObj(json)) throw new T212Error('Unexpected Trading 212 response: account summary is not an object')
  const cash = obj(json, 'cash', 'summary')
  const inv = obj(json, 'investments', 'summary')
  return {
    id: num(json, 'id', 'summary'),
    currency: str(json, 'currency', 'summary'),
    totalValue: num(json, 'totalValue', 'summary'),
    cash: {
      availableToTrade: num(cash, 'availableToTrade', 'summary.cash'),
      inPies: num(cash, 'inPies', 'summary.cash'),
      reservedForOrders: num(cash, 'reservedForOrders', 'summary.cash'),
    },
    investments: {
      currentValue: num(inv, 'currentValue', 'summary.investments'),
      realizedProfitLoss: num(inv, 'realizedProfitLoss', 'summary.investments'),
      totalCost: num(inv, 'totalCost', 'summary.investments'),
      unrealizedProfitLoss: num(inv, 'unrealizedProfitLoss', 'summary.investments'),
    },
  }
}

/** The docs describe the 200 body as a list of Position objects; anything else is an error, not a guess. */
export function parsePositions(json: unknown): Position[] {
  if (!Array.isArray(json)) throw new T212Error('Unexpected Trading 212 response: positions is not a list')
  return json.map((p, i) => {
    if (!isObj(p)) throw new T212Error(`Unexpected Trading 212 response: positions[${i}] is not an object`)
    const where = `positions[${i}]`
    const instrument = obj(p, 'instrument', where)
    const wallet = obj(p, 'walletImpact', where)
    const fx = wallet.fxImpact
    if (fx !== null && fx !== undefined && (typeof fx !== 'number' || !Number.isFinite(fx))) {
      throw new T212Error(`Unexpected Trading 212 response: ${where}.walletImpact.fxImpact is not a number or null`)
    }
    return {
      ticker: str(instrument, 'ticker', `${where}.instrument`),
      isin: str(instrument, 'isin', `${where}.instrument`),
      name: str(instrument, 'name', `${where}.instrument`),
      instrumentCurrency: str(instrument, 'currency', `${where}.instrument`),
      quantity: num(p, 'quantity', where),
      averagePricePaid: num(p, 'averagePricePaid', where),
      currentPrice: num(p, 'currentPrice', where),
      createdAt: str(p, 'createdAt', where),
      walletCurrency: str(wallet, 'currency', `${where}.walletImpact`),
      currentValue: num(wallet, 'currentValue', `${where}.walletImpact`),
      totalCost: num(wallet, 'totalCost', `${where}.walletImpact`),
      unrealizedProfitLoss: num(wallet, 'unrealizedProfitLoss', `${where}.walletImpact`),
      fxImpact: typeof fx === 'number' ? fx : null,
    }
  })
}

/**
 * The docs describe `totalValue` as "Investments value in your account's primary currency", which could
 * mean investments only or the whole account. Compare it with cash + investments so the sync can flag
 * which reading is true for a real account instead of assuming.
 */
export function totalValueCheck(s: AccountSummary): { cashPlusInvestments: number; matches: boolean; difference: number } {
  const cashPlusInvestments = s.cash.availableToTrade + s.cash.inPies + s.cash.reservedForOrders + s.investments.currentValue
  const difference = s.totalValue - cashPlusInvestments
  return { cashPlusInvestments, matches: Math.abs(difference) < 0.01, difference }
}
