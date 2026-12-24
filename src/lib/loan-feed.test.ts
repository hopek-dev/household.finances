import { describe, expect, it } from 'vitest'
import { ledgerLinesFromFeed, type FeedLine } from '../../supabase/functions/_shared/loanFeed'

const line = (id: string, date: string, amount: number, merchant = 'Interest Accrual'): FeedLine => ({ id, date, amount, description: null, merchant })

describe('loan ledger lines from the servicer feed', () => {
  it('turns accruals into interest and adds only what is newer than the ledger', () => {
    const feed = [line('a', '2026-11-24', -212.26), line('b', '2026-11-30', -43.7)]
    const added = ledgerLinesFromFeed(feed, [{ date: '2026-11-26', interest: 0 }], 'loan1')
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ external_id: 'loan1:b', date: '2026-11-30', description: 'Interest Accrual', principal: 0, interest: 43.7, fees: 0, estimated: false })
  })

  it('splits a payment interest first, then principal, and keeps the balance exact', () => {
    const feed = [line('a', '2026-10-24', -200), line('p', '2026-10-26', 1050, 'Loan Payment')]
    const [accrual, payment] = ledgerLinesFromFeed(feed, [], 'loan1')
    expect(payment).toMatchObject({ principal: -850, interest: -200, estimated: true })
    expect(accrual!.interest + payment!.interest + payment!.principal).toBe(-1050 + 200)
  })

  it('counts interest already unpaid in the ledger before the first payment', () => {
    const added = ledgerLinesFromFeed([line('p', '2026-12-01', 100, 'Loan Payment')], [{ date: '2026-11-01', interest: 60 }], 'loan1')
    expect(added[0]).toMatchObject({ interest: -60, principal: -40 })
  })

  it('pays only interest when the payment is smaller than it', () => {
    const feed = [line('a', '2026-10-24', -300), line('p', '2026-10-26', 100, 'Loan Payment'), line('q', '2026-10-27', 250, 'Loan Payment')]
    const added = ledgerLinesFromFeed(feed, [], 'l')
    expect(added.slice(1).map((l) => [l.interest, l.principal])).toEqual([[-100, 0], [-200, -50]])
  })

  it('numbers identical lines on a day and ignores zero amounts', () => {
    const feed = [line('a', '2026-10-24', -10), line('b', '2026-10-24', -10), line('z', '2026-10-24', 0)]
    expect(ledgerLinesFromFeed(feed, [], 'l').map((l) => l.occurrence)).toEqual([1, 2])
  })

  it('records another charge as a fee', () => {
    expect(ledgerLinesFromFeed([line('f', '2026-10-24', -25, 'Late fee')], [], 'l')[0]).toMatchObject({ fees: 25, interest: 0, description: 'Charge' })
  })
})
