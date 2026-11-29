import { describe, expect, it } from 'vitest'
import { compareLoanFeed } from './loanFeed'

const loan = { id: 'a', opening_balance: 0 }
const line = (date: string, principal: number, interest = 0) => ({ loan_id: 'a', date, principal, interest, fees: 0 })
const ledger = [line('2026-01-01', 1000), line('2026-09-30', 0, 12.5), line('2026-10-26', -100), { ...line('2026-11-01', 999), loan_id: 'b' }]

describe('loan ledger beside the feed', () => {
  it('shows how much more or less the servicer says is owed', () => {
    const c = compareLoanFeed(loan, ledger, { balance: -921.5, feed_latest: '2026-11-26' }, '2026-11-29')
    expect([c.ledger.toNumber(), c.feed!.toNumber(), c.difference!.toNumber()]).toEqual([912.5, 921.5, 9])
    expect([c.ledgerTo, c.staleSince]).toEqual(['2026-10-26', null])
  })
  it('doubts a feed whose lines have stopped, and says nothing without a balance', () => {
    expect(compareLoanFeed(loan, ledger, { balance: -900, feed_latest: '2026-09-26' }, '2026-11-29').staleSince).toBe('2026-09-26')
    expect(compareLoanFeed(loan, ledger, { balance: null, feed_latest: null }, '2026-11-29').difference).toBeNull()
    expect(compareLoanFeed(loan, ledger, undefined, '2026-11-29').feed).toBeNull()
  })
})
