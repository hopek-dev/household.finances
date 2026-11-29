import { describe, expect, it, vi } from 'vitest'
import {
  assertReadOnly,
  buildAuthUrl,
  createMonzoClient,
  exchangeCode,
  fetchTransactions,
  londonDate,
  minorToDecimal,
  MonzoError,
  parseAccounts,
  parseBalance,
  parseTokenResponse,
  parseTransactions,
  refreshTokens,
  type MonzoClient, fieldNames, parseMerchant } from './monzo.ts'

const tx = (id: string, created: string, amount = -510) => ({
  id,
  created,
  amount,
  currency: 'GBP',
  description: 'THE DE BEAUVOIR DELI C LONDON GBR',
  merchant: 'merch_00008zIcpbAKe8shBxXUtl',
  metadata: {},
  notes: '',
  is_load: false,
  settled: '2015-08-23T12:20:18Z',
  category: 'eating_out',
})
const tokenJson = { access_token: 'AT', client_id: 'c', expires_in: 21600, refresh_token: 'RT', token_type: 'Bearer', user_id: 'user_1' }
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })

describe('read-only guard', () => {
  it.each(['POST', 'PUT', 'PATCH', 'DELETE'])('blocks %s on the data client', (m) => {
    expect(() => assertReadOnly(m, '/accounts')).toThrow(/only allows GET/)
  })
  it.each(['/pots', '/pots/pot_1/deposit', '/pots/pot_1/withdraw', '/feed', '/webhooks', '/attachment/upload', '/transaction-receipts', '/oauth2/logout', '/oauth2/token'])(
    'blocks the path %s',
    (p) => {
      expect(() => assertReadOnly('GET', p)).toThrow(/not an allow-listed/)
    },
  )
  it('allows the four read endpoints', () => {
    for (const p of ['/ping/whoami', '/accounts', '/balance', '/transactions']) expect(() => assertReadOnly('GET', p)).not.toThrow()
  })
  it('refuses a non-allow-listed path without a network call', async () => {
    const f = vi.fn()
    // @ts-expect-error deliberately outside the allow-list
    await expect(createMonzoClient({ accessToken: 'x', fetchImpl: f as unknown as typeof fetch }).get('/pots')).rejects.toThrow(/Blocked/)
    expect(f).not.toHaveBeenCalled()
  })
})

describe('OAuth', () => {
  it('builds the documented authorisation URL', () => {
    const u = new URL(buildAuthUrl({ clientId: 'cid', redirectUri: 'https://x.test/cb', state: 'st' }))
    expect(u.origin + u.pathname).toBe('https://auth.monzo.com/')
    expect(Object.fromEntries(u.searchParams)).toEqual({ client_id: 'cid', redirect_uri: 'https://x.test/cb', response_type: 'code', state: 'st' })
  })

  it('parses a token response and computes the expiry', () => {
    const t = parseTokenResponse(tokenJson, new Date('2026-01-01T00:00:00Z'))
    expect(t).toMatchObject({ accessToken: 'AT', refreshToken: 'RT', userId: 'user_1' })
    expect(t.expiresAt.toISOString()).toBe('2026-01-01T06:00:00.000Z')
    expect(parseTokenResponse({ ...tokenJson, refresh_token: undefined }).refreshToken).toBeNull()
    expect(() => parseTokenResponse({ access_token: 'x' })).toThrow(/Unexpected Monzo token response/)
  })

  it('exchanges a code with a form-encoded POST to the token endpoint only', async () => {
    const f = vi.fn(async () => json(tokenJson))
    await exchangeCode({ clientId: 'cid', clientSecret: 'sec', code: 'abc', redirectUri: 'https://x.test/cb', fetchImpl: f as unknown as typeof fetch })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.monzo.com/oauth2/token')
    expect(init.method).toBe('POST')
    expect(init.redirect).toBe('error')
    expect(Object.fromEntries(new URLSearchParams(init.body as string))).toEqual({
      grant_type: 'authorization_code',
      code: 'abc',
      redirect_uri: 'https://x.test/cb',
      client_id: 'cid',
      client_secret: 'sec',
    })
  })

  it('refreshes with the refresh_token grant', async () => {
    const f = vi.fn(async () => json({ ...tokenJson, refresh_token: 'RT2' }))
    const t = await refreshTokens({ clientId: 'cid', clientSecret: 'sec', refreshToken: 'RT', fetchImpl: f as unknown as typeof fetch })
    expect(t.refreshToken).toBe('RT2')
    expect(Object.fromEntries(new URLSearchParams((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)).grant_type).toBe('refresh_token')
  })

  it('does not leak the secret or tokens in a failure message', async () => {
    const e = await exchangeCode({ clientId: 'cid', clientSecret: 'SUPERSECRET', code: 'abc', redirectUri: 'r', fetchImpl: (async () => json({ error: 'bad' }, 400)) as unknown as typeof fetch }).catch(
      (x: unknown) => x as Error,
    )
    expect(e).toBeInstanceOf(MonzoError)
    expect((e as Error).message).not.toMatch(/SUPERSECRET|abc/)
  })
})

describe('data client', () => {
  it('sends a Bearer GET and refuses redirects', async () => {
    const f = vi.fn(async () => json({ accounts: [] }))
    await createMonzoClient({ accessToken: 'AT', fetchImpl: f as unknown as typeof fetch, sleep: async () => {} }).get('/accounts', { account_type: 'uk_retail' })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.monzo.com/accounts?account_type=uk_retail')
    expect(init.method).toBe('GET')
    expect(init.redirect).toBe('error')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer AT')
  })

  it('explains 401/403 and 429 without echoing the token', async () => {
    const mk = (status: number) => createMonzoClient({ accessToken: 'SECRETTOKEN', fetchImpl: (async () => new Response('', { status })) as unknown as typeof fetch, sleep: async () => {} })
    await expect(mk(401).get('/accounts')).rejects.toThrow(/Approve access in the Monzo app/)
    await expect(mk(403).get('/accounts')).rejects.toMatchObject({ status: 403 })
    await expect(mk(429).get('/accounts')).rejects.toThrow(/rate limit/)
    const e = await mk(500).get('/accounts').catch((x: unknown) => x as Error)
    expect((e as Error).message).not.toContain('SECRETTOKEN')
  })
})

describe('parsing and conversion', () => {
  it('parses documented shapes', () => {
    expect(parseAccounts({ accounts: [{ id: 'acc_1', description: "Peter Pan's Account", created: '2015-11-13T12:17:42Z' }] }, 'joint')[0]).toMatchObject({ id: 'acc_1', kind: 'joint' })
    expect(parseBalance({ balance: 5000, total_balance: 6000, currency: 'GBP', spend_today: 0 })).toEqual({ balance: 5000, totalBalance: 6000, currency: 'GBP' })
    const [t] = parseTransactions({ transactions: [tx('tx_1', '2015-08-22T12:20:18Z')] })
    expect(t).toMatchObject({ id: 'tx_1', amountMinor: -510, merchantId: 'merch_00008zIcpbAKe8shBxXUtl', category: 'eating_out', isLoad: false, declineReason: null })
  })

  it('rejects shapes it does not recognise', () => {
    expect(() => parseAccounts({ items: [] }, 'current')).toThrow(/not a list/)
    expect(() => parseBalance({ balance: 1.5, total_balance: 2, currency: 'GBP' })).toThrow(/not an integer/)
    expect(() => parseTransactions({ transactions: [{ ...tx('t', 'c'), amount: '5' }] })).toThrow(/amount/)
  })

  it('converts minor units exactly', () => {
    expect(minorToDecimal(-510, 'GBP')).toBe('-5.10')
    expect(minorToDecimal(5, 'GBP')).toBe('0.05')
    expect(minorToDecimal(123456789, 'GBP')).toBe('1234567.89')
    expect(() => minorToDecimal(100, 'JPY')).toThrow(/Unsupported currency/)
  })

  it('maps instants to London calendar dates (BST and GMT)', () => {
    expect(londonDate('2026-06-30T23:30:00Z')).toBe('2026-07-01')
    expect(londonDate('2026-12-31T23:30:00Z')).toBe('2026-12-31')
    expect(londonDate('2026-05-01T00:00:00Z')).toBe('2026-05-01')
  })
})

describe('fetchTransactions', () => {
  /** A fake account holding transactions at given times; returns up to `limit` in the order given. */
  const fake = (times: string[], order: 'asc' | 'desc'): { client: MonzoClient; calls: number } => {
    const all = times.map((t, i) => tx(`tx_${i}`, t))
    const state = { calls: 0 }
    return {
      get calls() {
        return state.calls
      },
      client: {
        async get(_p, q) {
          state.calls++
          const since = Date.parse(q!.since!)
          const before = Date.parse(q!.before!)
          const inWin = all.filter((t) => Date.parse(t.created) >= since && Date.parse(t.created) < before)
          const sorted = order === 'asc' ? inWin : [...inWin].reverse()
          return { transactions: sorted.slice(0, Number(q!.limit)) }
        },
      },
    }
  }

  const from = new Date('2026-01-01T00:00:00Z')
  const to = new Date('2026-03-01T00:00:00Z')

  it.each(['asc', 'desc'] as const)('returns everything even when a window overflows a page (%s order)', async (order) => {
    // 250 transactions crammed into one day force repeated splitting.
    const times = Array.from({ length: 250 }, (_, i) => new Date(Date.parse('2026-01-10T00:00:00Z') + i * 60_000).toISOString())
    times.push('2026-02-20T12:00:00Z', '2026-01-01T00:00:00Z')
    const f = fake(times, order)
    const r = await fetchTransactions(f.client, 'acc_1', from, to)
    expect(r.transactions).toHaveLength(252)
    expect(new Set(r.transactions.map((t) => t.id)).size).toBe(252)
    expect(r.saturatedWindows).toEqual([])
  })

  it('uses a single request per 30-day window when nothing overflows', async () => {
    const f = fake(['2026-01-05T00:00:00Z'], 'asc')
    await fetchTransactions(f.client, 'acc_1', from, to)
    expect(f.calls).toBe(2) // Jan 1 - Jan 31, Jan 31 - Mar 1
  })

  it('reports a window that stays full at the smallest size instead of silently dropping data', async () => {
    const times = Array.from({ length: 150 }, () => '2026-01-10T00:00:00Z')
    const f = fake(times, 'asc')
    const r = await fetchTransactions(f.client, 'acc_1', from, to)
    expect(r.saturatedWindows.length).toBeGreaterThan(0)
  })
})

describe('merchant details', () => {
  it('allows retrieving one transaction, and nothing else under it', () => {
    expect(() => assertReadOnly('GET', '/transactions/tx_00009abc')).not.toThrow()
    for (const p of ['/transactions/tx_1/attachments', '/transactions/../pots', '/transactions/abc']) expect(() => assertReadOnly('GET', p)).toThrow(/not an allow-listed/)
    expect(() => assertReadOnly('PATCH', '/transactions/tx_1')).toThrow(/only allows GET/)
  })
  it('reads the expanded merchant, and reports field names without values', () => {
    expect(parseMerchant({ transaction: { merchant: { name: 'The De Beauvoir Deli Co.', category: 'eating_out', emoji: '🍞' } } })).toEqual({ name: 'The De Beauvoir Deli Co.', category: 'eating_out', emoji: '🍞' })
    expect(parseMerchant({ transaction: { merchant: 'merch_1' } })).toBeNull()
    expect(() => parseMerchant({})).toThrow(/transaction is missing/)
    expect(fieldNames({ transactions: [{ id: 'secret', counterparty: { name: 'Jane' } }, { notes: 'x' }] })).toEqual(['counterparty', 'counterparty.name', 'id', 'notes'])
  })
})
