import { describe, expect, it, vi } from 'vitest'
import { assertReadOnly, createT212Client, parseAccountSummary, parsePositions, T212Error, totalValueCheck } from './t212.ts'

const summary = {
  id: 12345678,
  currency: 'GBP',
  totalValue: 41188.82,
  cash: { availableToTrade: 100, inPies: 0, reservedForOrders: 0 },
  investments: { currentValue: 41088.82, realizedProfitLoss: 5, totalCost: 30000, unrealizedProfitLoss: 11088.82 },
}
const position = {
  averagePricePaid: 150.25,
  createdAt: '2024-03-01T10:00:00Z',
  currentPrice: 190.5,
  instrument: { currency: 'USD', isin: 'US0378331005', name: 'Apple', ticker: 'AAPL_US_EQ' },
  quantity: 10.5,
  quantityAvailableForTrading: 10.5,
  quantityInPies: 0,
  walletImpact: { currency: 'GBP', currentValue: 1580.12, fxImpact: -3.2, totalCost: 1300, unrealizedProfitLoss: 280.12 },
}

const ok = (body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json', ...headers } })

function client(fetchImpl: typeof fetch, extra = {}) {
  return createT212Client({
    apiKey: 'KEY',
    apiSecret: 'SECRET',
    environment: 'live',
    fetchImpl,
    sleep: async () => {},
    now: () => 0,
    ...extra,
  })
}

describe('read-only guard', () => {
  it.each(['POST', 'DELETE', 'PUT', 'PATCH'])('blocks %s', (m) => {
    expect(() => assertReadOnly(m, '/equity/positions')).toThrow(/only allows GET/)
  })

  it.each([
    '/equity/orders/market',
    '/equity/orders/limit',
    '/equity/orders/stop',
    '/equity/orders/stop_limit',
    '/equity/orders/123',
    '/equity/pies',
    '/equity/history/exports',
  ])('blocks the path %s even for GET', (p) => {
    expect(() => assertReadOnly('GET', p)).toThrow(/not an allow-listed/)
  })

  it('allows the two read endpoints', () => {
    expect(() => assertReadOnly('GET', '/equity/account/summary')).not.toThrow()
    expect(() => assertReadOnly('get', '/equity/positions')).not.toThrow()
  })

  it('refuses to call a non-allow-listed path through the client, without any network call', async () => {
    const f = vi.fn()
    // @ts-expect-error deliberately passing a path outside the allow-list
    await expect(client(f as unknown as typeof fetch).get('/equity/orders/market')).rejects.toThrow(/Blocked/)
    expect(f).not.toHaveBeenCalled()
  })
})

describe('requests', () => {
  it('sends a GET with HTTP Basic auth to the live host and refuses redirects', async () => {
    const f = vi.fn(async () => ok(summary))
    await client(f as unknown as typeof fetch).get('/equity/account/summary')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://live.trading212.com/api/v0/equity/account/summary')
    expect(init.method).toBe('GET')
    expect(init.redirect).toBe('error')
    expect((init.headers as Record<string, string>).Authorization).toBe('Basic ' + btoa('KEY:SECRET'))
    expect(init.body).toBeUndefined()
  })

  it('uses the demo host for demo connections', async () => {
    const f = vi.fn(async () => ok([]))
    await client(f as unknown as typeof fetch, { environment: 'demo' }).get('/equity/positions')
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe('https://demo.trading212.com/api/v0/equity/positions')
  })

  it('waits the documented interval between calls to the same endpoint', async () => {
    let t = 0
    const sleep = vi.fn(async (ms: number) => {
      t += ms
    })
    const c = client(vi.fn(async () => ok(summary)) as unknown as typeof fetch, { now: () => t, sleep })
    await c.get('/equity/account/summary')
    await c.get('/equity/account/summary')
    expect(sleep).toHaveBeenCalledTimes(1)
    expect(sleep).toHaveBeenCalledWith(5000)
  })

  it('reports rate limits with the reset time, and bad keys and scopes plainly', async () => {
    const limited = client((async () => new Response('', { status: 429, headers: { 'x-ratelimit-reset': '1800000000' } })) as unknown as typeof fetch)
    await expect(limited.get('/equity/positions')).rejects.toMatchObject({ status: 429, retryAtUnix: 1800000000 })
    await expect(client((async () => new Response('', { status: 401 })) as unknown as typeof fetch).get('/equity/positions')).rejects.toThrow(/rejected the API key/)
    await expect(client((async () => new Response('', { status: 403 })) as unknown as typeof fetch).get('/equity/positions')).rejects.toThrow(/missing a permission/)
  })

  it('never puts the credentials in an error message', async () => {
    const e = await client((async () => new Response('', { status: 500 })) as unknown as typeof fetch)
      .get('/equity/positions')
      .catch((x: unknown) => x as Error)
    expect(e).toBeInstanceOf(T212Error)
    expect((e as Error).message).not.toMatch(/KEY|SECRET|Basic/)
  })
})

describe('parsing', () => {
  it('parses the documented account summary', () => {
    const s = parseAccountSummary(summary)
    expect(s.id).toBe(12345678)
    expect(s.cash.availableToTrade).toBe(100)
    expect(s.investments.currentValue).toBe(41088.82)
  })

  it('rejects a summary with a missing or mistyped field instead of guessing', () => {
    expect(() => parseAccountSummary({ ...summary, totalValue: '41188.82' })).toThrow(/totalValue/)
    expect(() => parseAccountSummary({ ...summary, cash: undefined })).toThrow(/summary.cash/)
    expect(() => parseAccountSummary(null)).toThrow(/not an object/)
  })

  it('parses positions, including a null fxImpact', () => {
    const [p, q] = parsePositions([position, { ...position, walletImpact: { ...position.walletImpact, fxImpact: null } }])
    expect(p).toMatchObject({ ticker: 'AAPL_US_EQ', isin: 'US0378331005', quantity: 10.5, currentValue: 1580.12, fxImpact: -3.2, walletCurrency: 'GBP' })
    expect(q?.fxImpact).toBeNull()
    expect(parsePositions([])).toEqual([])
  })

  it('rejects a positions body that is not a list', () => {
    expect(() => parsePositions({ items: [position] })).toThrow(/not a list/)
    expect(() => parsePositions([{ ...position, instrument: undefined }])).toThrow(/instrument/)
  })

  it('flags whether totalValue equals cash plus investments', () => {
    expect(totalValueCheck(parseAccountSummary(summary)).matches).toBe(true)
    const investmentsOnly = totalValueCheck(parseAccountSummary({ ...summary, totalValue: 41088.82 }))
    expect(investmentsOnly.matches).toBe(false)
    expect(investmentsOnly.difference).toBeCloseTo(-100, 6)
  })
})
