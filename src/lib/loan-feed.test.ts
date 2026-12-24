import { describe, expect, it } from 'vitest'
import { ACCRUED_DESCRIPTION, accruedGap, ledgerLinesFromFeed, splitEvidence, type FeedLine, type LedgerLine } from '../../supabase/functions/_shared/loanFeed'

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


describe('checking how earlier payments were split', () => {
  const accrual = (date: string, interest: number): LedgerLine => ({ date, description: 'Interest Accrual', principal: 0, interest, fees: 0 })
  const payment = (date: string, principal: number, interest: number): LedgerLine => ({ date, description: 'Loan Payment', principal, interest, fees: 0 })
  const interestFirst = [accrual('2026-01-24', 200), accrual('2026-01-26', 10), payment('2026-01-26', -840, -210), accrual('2026-02-24', 195), payment('2026-02-26', -855, -195), accrual('2026-03-24', 190), payment('2026-03-26', -860, -190)]

  it('confirms interest first from the servicer’s own earlier splits', () => {
    expect(splitEvidence(interestFirst)).toEqual({ checked: 3, interestFirst: 3, confirmed: true })
  })

  it('does not confirm another rule, or too little history', () => {
    const allPrincipal = interestFirst.map((l) => (/payment/i.test(l.description!) ? { ...l, principal: l.principal! + l.interest, interest: 0 } : l))
    expect(splitEvidence(allPrincipal).confirmed).toBe(false)
    expect(splitEvidence(interestFirst.slice(0, 5))).toMatchObject({ checked: 2, confirmed: false })
    expect(splitEvidence([])).toEqual({ checked: 0, interestFirst: 0, confirmed: false })
  })

  it('then adds payments plainly, and as estimates when it could not confirm', () => {
    const feed = [line('p', '2026-04-26', 1000, 'Loan Payment'), line('a', '2026-04-24', -180)]
    expect(ledgerLinesFromFeed(feed, interestFirst, 'l').map((l) => [l.description, l.estimated])).toEqual([['Interest Accrual', false], ['Loan Payment', false]])
    expect(ledgerLinesFromFeed(feed, [{ date: '2026-03-01', interest: 0 }], 'l').map((l) => l.estimated)).toEqual([false, true])
  })
})

describe('interest accrued since the last posting', () => {
  it('is the amount the servicer owes beyond the posted ledger', () => {
    const lines = [{ date: '2026-11-30', description: 'Interest Accrual', principal: 0, interest: 100, fees: 0 }]
    expect(accruedGap(lines, 1000, 1269.15)).toBe(169.15)
  })

  it('ignores an earlier accrued line, so it is replaced and never counted twice', () => {
    const lines = [
      { date: '2026-11-30', description: 'Interest Accrual', principal: 0, interest: 100, fees: 0 },
      { date: '2026-12-20', description: ACCRUED_DESCRIPTION, principal: 0, interest: 150, fees: 0 },
    ]
    expect(accruedGap(lines, 1000, 1269.15)).toBe(169.15)
  })

  it('is left out when the ledger already meets or exceeds the balance', () => {
    expect(accruedGap([], 1000, 1000)).toBeNull()
    expect(accruedGap([], 1000, 990)).toBeNull()
  })

  it('does not stop later postings: the accrued line sets no latest date', () => {
    const ledger = [
      { date: '2026-11-30', description: 'Interest Accrual', interest: 100 },
      { date: '2026-12-24', description: ACCRUED_DESCRIPTION, interest: 169.15 },
    ]
    const added = ledgerLinesFromFeed([line('c', '2026-12-31', -190)], ledger, 'loan1')
    expect(added).toHaveLength(1)
    expect(added[0]).toMatchObject({ date: '2026-12-31', interest: 190 })
  })
})
