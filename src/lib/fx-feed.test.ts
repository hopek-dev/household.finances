import { describe, expect, it, vi } from 'vitest'
import { fetchRates, parseRates } from '../../supabase/functions/_shared/fxFeed'

const row = (quote: string, rate: number, date = '2026-11-29') => ({ date, base: 'GBP', quote, rate })
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('exchange rate feed', () => {
  it('stores pounds per unit, and never a date in the future', () => {
    const rates = parseRates([row('USD', 1.3129, '2026-11-30'), row('GHS', 15.4915, '2026-11-27'), row('EUR', 1.2)], ['USD', 'GHS'], '2026-11-29')
    expect(rates).toEqual([
      { currency: 'USD', rate_to_gbp: 0.76167263, as_of: '2026-11-29' },
      { currency: 'GHS', rate_to_gbp: 0.06455153, as_of: '2026-11-27' },
    ])
  })

  it('refuses a rate it cannot trust', () => {
    expect(() => parseRates([row('USD', 0)], ['USD'], '2026-11-29')).toThrow(/unreadable/)
    expect(() => parseRates({ message: 'x' }, ['USD'], '2026-11-29')).toThrow(/unexpected/)
  })

  it('asks only for foreign currencies, once each', async () => {
    const fetchImpl = vi.fn(async () => reply([row('GHS', 15), row('USD', 1.3)]))
    await fetchRates(['GBP', 'USD', 'usd ', 'GHS'], '2026-11-29', fetchImpl as unknown as typeof fetch)
    expect(fetchImpl).toHaveBeenCalledExactlyOnceWith('https://api.frankfurter.dev/v2/rates?base=GBP&quotes=GHS,USD', { method: 'GET', redirect: 'error' })
  })

  it('keeps the others when one currency is not carried', async () => {
    const fetchImpl = async (url: string) => (url.includes('XXX') ? reply({ message: 'invalid currency' }, 422) : reply([row('USD', 1.3)]))
    const r = await fetchRates(['USD', 'XXX'], '2026-11-29', fetchImpl as unknown as typeof fetch)
    expect([r.rates.map((x) => x.currency), r.missing]).toEqual([['USD'], ['XXX']])
  })

  it('reports a feed that is down', async () => {
    const fetchImpl = async () => reply({}, 500)
    await expect(fetchRates(['USD'], '2026-11-29', fetchImpl as unknown as typeof fetch)).rejects.toThrow(/answered 500/)
  })
})
