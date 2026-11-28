import { describe, expect, it } from 'vitest'
import { balanceAsOf, ledgerKey, numberOccurrences } from './loan-ledger'

const line = (date: string, interest: number, description = 'Interest Accrual', loan_id = 'L1') => ({ loan_id, date, description, principal: 0, interest, fees: 0 })

describe('numberOccurrences', () => {
  it('numbers identical lines 1, 2, ... and leaves different ones at 1', () => {
    const r = numberOccurrences([line('2026-01-01', 5), line('2026-01-01', 5), line('2026-01-01', 6), line('2026-01-02', 5), line('2026-01-01', 5)])
    expect(r.map((x) => x.occurrence)).toEqual([1, 2, 1, 1, 3])
  })

  it('numbers a longer file the same way for the lines it shares with a shorter one', () => {
    const short = numberOccurrences([line('2026-01-01', 5), line('2026-01-01', 5)])
    const long = numberOccurrences([line('2026-01-01', 5), line('2026-01-01', 5), line('2026-02-01', 5)])
    expect(long.slice(0, 2).map((x) => [ledgerKey(x), x.occurrence])).toEqual(short.map((x) => [ledgerKey(x), x.occurrence]))
  })

  it('keeps loans apart', () => {
    expect(numberOccurrences([line('2026-01-01', 5), line('2026-01-01', 5, 'Interest Accrual', 'L2')]).map((x) => x.occurrence)).toEqual([1, 1])
  })
})

describe('balanceAsOf', () => {
  const rows = [
    { date: '2026-01-01', principal: 1000, interest: 0, fees: 0 },
    { date: '2026-01-31', principal: 0, interest: 10.1, fees: 0 },
    { date: '2026-02-28', principal: -200.05, interest: -9.95, fees: 0 },
    { date: '2026-03-31', principal: 0, interest: 12.34, fees: 0.1 },
  ]
  it('sums up to and including the date', () => {
    expect(balanceAsOf(0, rows, '2025-12-31')).toBe(0)
    expect(balanceAsOf(0, rows, '2026-01-31')).toBe(1010.1)
    expect(balanceAsOf(0, rows, '2026-02-28')).toBe(800.1)
    expect(balanceAsOf(0, rows, '2026-12-31')).toBe(812.54)
  })
  it('is exact to the cent where plain floats drift, and includes the opening balance', () => {
    const many = Array.from({ length: 1000 }, () => ({ date: '2026-01-01', principal: 0, interest: 0.1, fees: 0 }))
    expect(balanceAsOf(5, many, '2026-01-01')).toBe(105)
  })
})
