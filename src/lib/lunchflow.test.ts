import { describe, expect, it, vi } from 'vitest'
import { alreadyStored, isCardPayment } from '../../supabase/functions/_shared/cardMatch'
import { assertReadOnly, createLunchFlowClient, parseAccounts, parseBalance, parseTransactions, storedBalance } from '../../supabase/functions/_shared/lunchflow'

const txn = { id: 'abc', accountId: 1, amount: -4.5, currency: 'GBP', date: '2026-10-01', merchant: 'Coffee Shop', description: 'COFFEE SHOP LONDON', isPending: false }

describe('Lunch Flow client', () => {
  it('only reads, from the allow-listed paths', () => {
    expect(() => assertReadOnly('GET', '/accounts/12/transactions')).not.toThrow()
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(() => assertReadOnly(method, '/accounts')).toThrow(/only allows GET/)
    expect(() => assertReadOnly('GET', '/accounts/12/../../users')).toThrow(/allow-listed/)
  })

  it('sends the key as a header and never repeats it in an error', async () => {
    const fetchImpl = vi.fn(async () => new Response('bad key secret-key', { status: 401 }))
    const error = await createLunchFlowClient({ apiKey: 'secret-key', fetchImpl: fetchImpl as unknown as typeof fetch })
      .get('/accounts')
      .catch((e: Error) => e)
    expect(fetchImpl).toHaveBeenCalledWith('https://www.lunchflow.app/api/v1/accounts', { method: 'GET', headers: { 'x-api-key': 'secret-key' }, redirect: 'error' })
    expect((error as Error).message).toMatch(/401: check LUNCHFLOW_API_KEY/)
    expect((error as Error).message).not.toContain('secret-key')
  })

  it('reads accounts, balances and posted transactions, and refuses malformed ones', () => {
    expect(parseAccounts({ accounts: [{ id: 7, name: 'Gold', institution_name: 'American Express', status: 'ACTIVE' }] })).toEqual([{ id: '7', name: 'Gold', institution: 'American Express', status: 'ACTIVE' }])
    expect(parseBalance({ balance: { amount: -120.5, currency: 'GBP' } })).toEqual({ amount: -120.5, currency: 'GBP' })
    expect(parseTransactions({ transactions: [txn, { ...txn, id: 'def', isPending: true }] }).map((t) => t.id)).toEqual(['abc'])
    expect(() => parseTransactions({ transactions: [{ ...txn, amount: '4.50' }] })).toThrow()
    expect(() => parseTransactions({})).toThrow(/transactions/)
  })
})

describe('the same card transaction by two routes', () => {
  const synced = { date: '2026-09-03', amount: -4.5, description: 'COFFEE SHOP LONDON', merchant_name: 'Coffee Shop' }

  it('matches one for one, so two identical purchases stay two', () => {
    expect([...alreadyStored([synced, synced], [synced])]).toHaveLength(1)
    expect([...alreadyStored([synced, synced], [synced, synced])]).toHaveLength(2)
  })

  it('allows the dates to differ by a few days only when the wording agrees', () => {
    expect(alreadyStored([{ ...synced, date: '2026-09-01', description: 'COFFEE SHOP' }], [synced]).size).toBe(1)
    expect(alreadyStored([{ date: '2026-09-02', amount: -4.5, description: 'BAKERY' }], [synced]).size).toBe(0)
    expect(alreadyStored([{ ...synced, date: '2026-08-20' }], [synced]).size).toBe(0)
    expect(alreadyStored([{ ...synced, amount: -4.51 }], [synced]).size).toBe(0)
  })

  it('prefers the same day over a nearby one', () => {
    const earlier = { ...synced, date: '2026-09-01' }
    expect([...alreadyStored([earlier, synced], [synced])]).toEqual([1])
  })

  it('knows a payment to the card', () => {
    expect(isCardPayment({ date: '2026-09-03', amount: 200, description: 'PAYMENT RECEIVED - THANK YOU' })).toBe(true)
    expect(isCardPayment({ date: '2026-09-03', amount: 20, description: 'SHOP REFUND' })).toBe(false)
  })
})

describe('the balance stored for a linked account', () => {
  it('is what is owed for a card and what is held for cash', () => {
    expect(storedBalance('liability', -1081.75)).toBe(1081.75)
    expect(storedBalance('cash', 960.02)).toBe(960.02)
    expect(storedBalance('cash', -12)).toBe(-12)
    expect(storedBalance('liability', 0)).toBe(0)
    expect(Object.is(storedBalance('liability', 0), 0)).toBe(true)
  })
})

