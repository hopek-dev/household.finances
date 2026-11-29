// Exchange rates from Frankfurter (https://frankfurter.dev): free, no key, reference rates blended from official sources.
//
// Facts below come from https://frankfurter.dev/ and live calls, read on 2026-11-29:
//   - GET https://api.frankfurter.dev/v2/rates?base=GBP&quotes=USD,GHS -> [{ date, base, quote, rate }]
//   - rate is units of the quote currency per 1 of the base (middle rate)
//   - A currency it does not know answers 422 for the whole request
//   - A row can be dated the day after today (not explained by the docs), so dates are capped at today
//
// No Deno or Node APIs are used, so Vitest tests this file directly.

export const FX_SOURCE = 'frankfurter'
const URL_BASE = 'https://api.frankfurter.dev/v2/rates'

export class FxError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = 'FxError'
  }
}

export interface FxRate {
  currency: string
  /** Pounds per one unit, as the app stores it. */
  rate_to_gbp: number
  as_of: string
}

/** Turns the feed's units-per-pound rows into pounds-per-unit, keeping only the currencies asked for. */
export function parseRates(body: unknown, wanted: string[], today: string): FxRate[] {
  if (!Array.isArray(body)) throw new FxError('The rate feed replied with something unexpected')
  return body.flatMap((raw): FxRate[] => {
    const r = (raw ?? {}) as { date?: unknown; base?: unknown; quote?: unknown; rate?: unknown }
    if (r.base !== 'GBP' || typeof r.quote !== 'string' || !wanted.includes(r.quote)) return []
    if (typeof r.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || typeof r.rate !== 'number' || !Number.isFinite(r.rate) || r.rate <= 0) {
      throw new FxError(`The rate feed sent an unreadable rate for ${r.quote}`)
    }
    return [{ currency: r.quote, rate_to_gbp: Number((1 / r.rate).toFixed(8)), as_of: r.date > today ? today : r.date }]
  })
}

async function request(codes: string[], fetchImpl: typeof fetch): Promise<unknown> {
  const res = await fetchImpl(`${URL_BASE}?base=GBP&quotes=${codes.join(',')}`, { method: 'GET', redirect: 'error' }).catch(() => {
    throw new FxError('The rate feed could not be reached')
  })
  if (!res.ok) throw new FxError(`The rate feed answered ${res.status}`, res.status)
  return await res.json()
}

/** Latest rates for the currencies wanted. One the feed does not carry is reported, without losing the others. */
export async function fetchRates(currencies: string[], today: string, fetchImpl: typeof fetch = fetch): Promise<{ rates: FxRate[]; missing: string[] }> {
  const wanted = [...new Set(currencies.map((c) => c.trim().toUpperCase()))].filter((c) => /^[A-Z]{3}$/.test(c) && c !== 'GBP').sort()
  if (wanted.length === 0) return { rates: [], missing: [] }
  let rates: FxRate[]
  try {
    rates = parseRates(await request(wanted, fetchImpl), wanted, today)
  } catch (e) {
    if (!(e instanceof FxError) || e.status !== 422) throw e
    rates = []
    for (const code of wanted) {
      try {
        rates.push(...parseRates(await request([code], fetchImpl), [code], today))
      } catch (one) {
        if (!(one instanceof FxError) || (one.status !== 422 && one.status !== 404)) throw one
      }
    }
  }
  return { rates, missing: wanted.filter((c) => !rates.some((r) => r.currency === c)) }
}
