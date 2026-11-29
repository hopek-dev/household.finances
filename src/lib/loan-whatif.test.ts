import { describe, expect, it } from 'vitest'
import { currentAssumptions } from '@/lib/finance'
import { addMonthsYm, buildPlan, combinedBalance, EMPTY_WHATIF, impactGrid, monthIndex, nextMonthNamed, parseWhatIf, summarisePlan, type PlanBase } from './loan-whatif'

const rows = [
  ['hope_loan_rate', 0.048821722629055715],
  ['vanessa_loan_rate', 0.05],
  ['hope_loan_monthly_payment', 1500],
  ['vanessa_loan_monthly_payment', 170],
  ['hope_loan_annual_lump', 10000],
  ['loan1_payment_after_sales', 500],
  ['loan2_payment_after_sales', 1000],
].map(([key, v]) => ({ key: key as string, value_type: 'amount', value_numeric: v as number, value_text: null, effective_from: '2026-01-01' }))
const assumptions = currentAssumptions([...rows, { key: 'asset_sale_scenario', value_type: 'text', value_numeric: null, value_text: 'stocks_shares', effective_from: '2026-01-01' }], '2026-11-28')

// Today is 28 Nov 2026, so the schedule starts December 2026.
const base: PlanBase = { loan1Usd: 64936.19, loan2Usd: 66708.86, usdRate: 0.7416, vanessaGbp: 14300, assumptions, sales: [], today: '2026-11-28' }
const START = '2026-12'

describe('months', () => {
  it('numbers schedule months from the start', () => {
    expect(monthIndex(START, '2026-12')).toBe(1)
    expect(monthIndex(START, '2027-06')).toBe(7)
    expect(monthIndex(START, '2028-01')).toBe(14)
    expect(monthIndex(START, '2026-11')).toBeNull()
    expect(monthIndex(START, 'June 2027')).toBeNull()
    expect(monthIndex(START, '2027-13')).toBeNull()
  })
  it('finds the next named calendar month', () => {
    expect(nextMonthNamed(START, 6)).toBe('2027-06')
    expect(nextMonthNamed(START, 12)).toBe('2026-12')
    expect(nextMonthNamed('2027-07', 6)).toBe('2028-06')
  })
})

describe('addMonthsYm', () => {
  it('adds and subtracts months across years', () => {
    expect(addMonthsYm('2026-12', 1)).toBe('2027-01')
    expect(addMonthsYm('2026-12', 6)).toBe('2027-06')
    expect(addMonthsYm('2027-01', -1)).toBe('2026-12')
    expect(addMonthsYm('2026-03', 24)).toBe('2028-03')
  })
})

describe('parseWhatIf', () => {
  it('turns the form into overrides and leaves blanks alone', () => {
    const p = parseWhatIf(
      { ...EMPTY_WHATIF, monthly: '2000', ratePct: '5.5', oneOffs: [{ id: 'a', month: '2027-06', amount: '5000', allocation: 'pro_rata' }], changes: [{ id: 'b', from: '2027-01', monthly: '0' }] },
      START,
    )
    expect(p.errors).toEqual([])
    expect(p.overrides).toMatchObject({ hopeMonthly: 2000, hopeRate: 0.055, extraPayments: [{ month: 7, amount: 5000, allocation: 'pro_rata' }], paymentSteps: [{ fromMonth: 2, monthly: 0 }] })
    expect(p.overrides.annualLump).toBeUndefined()
    expect(p.fx).toBeNull()
  })

  it('explains what is wrong in plain words', () => {
    const p = parseWhatIf(
      { ...EMPTY_WHATIF, monthly: 'abc', fx: '-1', oneOffs: [{ id: 'a', month: '2025-01', amount: '100', allocation: 'pro_rata' }, { id: 'b', month: '2027-06', amount: '', allocation: 'pro_rata' }], changes: [{ id: 'c', from: '2027-02', monthly: '-5' }] },
      START,
    )
    expect(p.errors).toHaveLength(5)
    expect(p.errors.join(' ')).toMatch(/Monthly payment/)
    expect(p.errors.join(' ')).toMatch(/USD rate/)
    expect(p.errors.join(' ')).toMatch(/choose a month from 2026-12 onwards/)
    expect(p.errors.join(' ')).toMatch(/amount above 0/)
    expect(p.errors.join(' ')).toMatch(/0 or more/)
  })
})

describe("Vanessa's start in a what-if", () => {
  it('reads the three modes and validates the month', () => {
    expect(parseWhatIf({ ...EMPTY_WHATIF }, START).overrides.vanessaStart).toBeUndefined() // as set in Settings
    expect(parseWhatIf({ ...EMPTY_WHATIF, vanessaStartMode: 'none' }, START).overrides.vanessaStart).toBeNull()
    expect(parseWhatIf({ ...EMPTY_WHATIF, vanessaStartMode: 'month', vanessaStart: '2028-03' }, START).overrides.vanessaStart).toBe('2028-03')
    expect(parseWhatIf({ ...EMPTY_WHATIF, vanessaStartMode: 'month', vanessaStart: '' }, START).errors.join()).toMatch(/Vanessa's start/)
  })

  it('starting her payments sooner clears her loan and saves interest; none leaves it growing', () => {
    const none = summarisePlan(buildPlan(base)) // the test assumptions set no start date
    expect(none.vanessaStart).toBeNull()
    expect(none.vanessaStatus).toBe('not paying yet')
    expect(none.vanessaCleared).toBeNull()
    const early = summarisePlan(buildPlan(base, parseWhatIf({ ...EMPTY_WHATIF, vanessaStartMode: 'month', vanessaStart: '2027-06' }, START)))
    const late = summarisePlan(buildPlan(base, parseWhatIf({ ...EMPTY_WHATIF, vanessaStartMode: 'month', vanessaStart: '2031-06' }, START)))
    expect(early.vanessaStart).toBe('2027-06')
    expect(early.vanessaCleared).not.toBeNull()
    expect(early.vanessaInterest.toNumber()).toBeLessThan(late.vanessaInterest.toNumber())
    expect(late.vanessaInterest.toNumber()).toBeLessThan(none.vanessaInterest.toNumber())
    expect(early.vanessaMonth!).toBeLessThan(late.vanessaMonth!)
  })

  it('reports no balance when she has no loan', () => {
    expect(summarisePlan(buildPlan({ ...base, vanessaGbp: null })).vanessaStatus).toBe('no balance')
  })
})

describe('scenarios', () => {
  const plain = summarisePlan(buildPlan(base))

  it('reproduces today’s plan with no changes', () => {
    const same = summarisePlan(buildPlan(base, parseWhatIf(EMPTY_WHATIF, START)))
    expect(same.totalInterest.toNumber()).toBeCloseTo(plain.totalInterest.toNumber(), 8)
    expect(same.hopeMonths).toBe(plain.hopeMonths)
  })

  it('a one-off payment in June 2027 saves interest and time', () => {
    const p = parseWhatIf({ ...EMPTY_WHATIF, oneOffs: [{ id: 'a', month: '2027-06', amount: '10000', allocation: 'pro_rata' }] }, START)
    const s = summarisePlan(buildPlan(base, p))
    expect(s.hopeInterest.toNumber()).toBeLessThan(plain.hopeInterest.toNumber())
    expect(s.hopeMonths).toBeLessThanOrEqual(plain.hopeMonths)
    expect(s.totalInterest.toNumber()).toBeLessThan(plain.totalInterest.toNumber())
  })

  it('pausing payments for three months costs interest', () => {
    const p = parseWhatIf({ ...EMPTY_WHATIF, changes: [{ id: 'a', from: '2027-03', monthly: '0' }, { id: 'b', from: '2027-06', monthly: '1500' }] }, START)
    const s = summarisePlan(buildPlan(base, p))
    expect(s.hopeInterest.toNumber()).toBeGreaterThan(plain.hopeInterest.toNumber())
  })

  it('a weaker pound makes the USD loans cost more pounds; a stronger one, fewer', () => {
    const weaker = summarisePlan(buildPlan(base, parseWhatIf({ ...EMPTY_WHATIF, fx: '0.70' }, START)))
    const stronger = summarisePlan(buildPlan(base, parseWhatIf({ ...EMPTY_WHATIF, fx: '0.80' }, START)))
    expect(stronger.hopeMonths).toBeGreaterThan(weaker.hopeMonths) // higher GBP per USD = bigger debt in pounds
  })

  it('compares combined balances month by month', () => {
    const a = combinedBalance(buildPlan(base), 24)
    expect(a).toHaveLength(24)
    expect(a[0]!.toNumber()).toBeLessThan(64936.19 * 0.7416 + 66708.86 * 0.7416 + 14300)
    expect(a[23]!.toNumber()).toBeLessThan(a[0]!.toNumber())
  })
})

describe('impactGrid', () => {
  it('saves more for bigger and earlier payments', () => {
    const grid = impactGrid(base, [1000, 5000, 20000], [1, 12, 24])
    const saved = (r: number, c: number) => grid[r]![c]!.interestSaved.toNumber()
    expect(saved(1, 0)).toBeGreaterThan(saved(0, 0)) // bigger saves more
    expect(saved(2, 0)).toBeGreaterThan(saved(1, 0))
    expect(saved(1, 0)).toBeGreaterThan(saved(1, 1)) // earlier saves more
    expect(saved(1, 1)).toBeGreaterThan(saved(1, 2))
    expect(grid[2]![0]!.monthsSaved).toBeGreaterThanOrEqual(grid[0]![0]!.monthsSaved)
    expect(saved(0, 0)).toBeGreaterThan(0)
  })
})
