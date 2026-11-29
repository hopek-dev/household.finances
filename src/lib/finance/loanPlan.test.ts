import { describe, expect, it } from 'vitest'
import { currentAssumptions } from './model'
import { loanPlan, studentLoanYearEnds } from './loanPlan'

const usd = 0.7416
const rows = [
  ['hope_loan_rate', 0.048821722629055715],
  ['vanessa_loan_rate', 0.05],
  ['hope_loan_monthly_payment', 1500],
  ['vanessa_loan_monthly_payment', 170],
  ['hope_loan_annual_lump', 10000],
  ['loan1_payment_after_sales', 500],
  ['loan2_payment_after_sales', 1000],
].map(([key, v]) => ({ key: key as string, value_type: 'amount', value_numeric: v as number, value_text: null, effective_from: '2026-01-01' }))
const assumptions = (scenario: string, vanessaStart?: string) =>
  currentAssumptions(
    [
      ...rows,
      { key: 'asset_sale_scenario', value_type: 'text', value_numeric: null, value_text: scenario, effective_from: '2026-01-01' },
      ...(vanessaStart !== undefined ? [{ key: 'vanessa_loan_start', value_type: 'text', value_numeric: null, value_text: vanessaStart, effective_from: '2026-01-01' }] : []),
    ],
    '2026-11-28',
  )

const base = { hopeLoan1Gbp: 64936.19 * usd, hopeLoan2Gbp: 66708.86 * usd, vanessaGbp: 14300, sales: [{ proceeds: 26721.6, sale_month: 6 }] }

describe('loanPlan', () => {
  it('reproduces the workbook schedules when the schedule starts in June (first May is month 12)', () => {
    const p = loanPlan({ ...base, assumptions: assumptions('stocks_shares'), today: '2026-05-20' })
    expect(p.start).toBe('2026-06')
    expect(p.firstLumpMonth).toBe(12)
    expect(p.scenario).toBe('stocks_shares')
    expect(p.hope.monthsToPayoff).toBe(48)
    expect(p.hope.totalInterest.toNumber()).toBeCloseTo(10405.238, 3)
    // No start date decided for Vanessa yet: she does not pay, and her interest is added to her balance.
    expect(p.vanessaStartMonth).toBeNull()
    expect(p.vanessa?.monthsPaying).toBe(0)
    expect(p.vanessa!.yearEndBalances[1]!.toNumber()).toBeGreaterThan(14300)
  })

  it('aligns the lump to May for any start month', () => {
    const p = loanPlan({ ...base, assumptions: assumptions('stocks_shares'), today: '2026-11-28' })
    expect(p.start).toBe('2026-12')
    expect(p.firstLumpMonth).toBe(6)
  })

  it('sends planned sale proceeds to the loan only in the debt paydown scenario', () => {
    const invest = loanPlan({ ...base, assumptions: assumptions('stocks_shares'), today: '2026-05-20' })
    const debt = loanPlan({ ...base, assumptions: assumptions('debt_paydown'), today: '2026-05-20' })
    expect(debt.scenario).toBe('debt_paydown')
    expect(debt.hope.monthsToPayoff).toBeLessThan(invest.hope.monthsToPayoff)
    expect(debt.hope.totalInterest.toNumber()).toBeLessThan(invest.hope.totalInterest.toNumber())
  })

  it('accepts a rate override and tolerates no Vanessa loan', () => {
    const p = loanPlan({ ...base, vanessaGbp: null, hopeRate: 0.1, assumptions: assumptions('stocks_shares'), today: '2026-05-20' })
    expect(p.vanessa).toBeNull()
    expect(p.hope.totalInterest.toNumber()).toBeGreaterThan(15000)
  })

  it('applies what-if overrides: a one-off payment, a higher monthly payment and a bigger lump', () => {
    const input = { ...base, assumptions: assumptions('stocks_shares'), today: '2026-05-20' }
    const plain = loanPlan(input)
    const oneOff = loanPlan({ ...input, extraPayments: [{ month: 13, amount: 10000 }] })
    expect(oneOff.hope.totalInterest.toNumber()).toBeLessThan(plain.hope.totalInterest.toNumber())
    const faster = loanPlan({ ...input, hopeMonthly: 2500 })
    expect(faster.monthlyPayment.toNumber()).toBe(2500)
    expect(faster.hope.monthsToPayoff).toBeLessThan(plain.hope.monthsToPayoff)
    expect(loanPlan({ ...input, annualLump: 20000 }).hope.monthsToPayoff).toBeLessThan(plain.hope.monthsToPayoff)
    expect(loanPlan({ ...input, paymentSteps: [{ fromMonth: 13, monthly: 3000 }] }).hope.monthsToPayoff).toBeLessThan(plain.hope.monthsToPayoff)
  })

  describe("Vanessa's start date", () => {
    const input = { ...base, today: '2026-05-20' } // schedule starts June 2026

    it('pays from the month the household decides, whatever Hope is doing', () => {
      const p = loanPlan({ ...input, assumptions: assumptions('stocks_shares', '2027-06') })
      expect(p.vanessaStartMonth).toBe(13)
      expect(p.vanessa!.months[11]!.principal.toNumber()).toBeLessThan(0) // still accruing in May 2027
      expect(p.vanessa!.months[12]!.principal.toNumber()).toBeGreaterThan(0) // paying from June 2027
      expect(p.vanessa!.monthsPaying).toBeGreaterThan(0)
    })

    it('is not affected by when Hope clears', () => {
      const slow = loanPlan({ ...input, assumptions: assumptions('stocks_shares', '2027-06') })
      const fast = loanPlan({ ...input, assumptions: assumptions('stocks_shares', '2027-06'), hopeMonthly: 3000 })
      expect(fast.hope.monthsToPayoff).toBeLessThan(slow.hope.monthsToPayoff)
      expect(fast.vanessa!.months.map((m) => m.closing.toFixed(6))).toEqual(slow.vanessa!.months.map((m) => m.closing.toFixed(6)))
    })

    it('an earlier start clears her sooner and costs less interest', () => {
      const late = loanPlan({ ...input, assumptions: assumptions('stocks_shares', '2029-01') }).vanessa!
      const early = loanPlan({ ...input, assumptions: assumptions('stocks_shares', '2027-01') }).vanessa!
      expect(early.totalInterest.toNumber()).toBeLessThan(late.totalInterest.toNumber())
      const cleared = (v: typeof early) => v.months.findIndex((m) => m.closing.isZero())
      expect(cleared(early)).toBeGreaterThanOrEqual(0)
      expect(cleared(early)).toBeLessThan(cleared(late) === -1 ? Infinity : cleared(late))
    })

    it('treats a blank, invalid or missing start as not decided, and a past month as already due', () => {
      for (const s of ['', 'soon', '2027-13']) expect(loanPlan({ ...input, assumptions: assumptions('stocks_shares', s) }).vanessaStartMonth).toBeNull()
      expect(loanPlan({ ...input, assumptions: assumptions('stocks_shares') }).vanessaStartMonth).toBeNull()
      expect(loanPlan({ ...input, assumptions: assumptions('stocks_shares', '2025-01') }).vanessaStartMonth).toBe(1)
    })

    it('a what-if can set or cancel the start without touching the assumption', () => {
      const withAssumption = assumptions('stocks_shares', '2027-06')
      expect(loanPlan({ ...input, assumptions: withAssumption, vanessaStart: '2026-09' }).vanessaStartMonth).toBe(4)
      expect(loanPlan({ ...input, assumptions: withAssumption, vanessaStart: null }).vanessaStartMonth).toBeNull()
      expect(loanPlan({ ...input, assumptions: assumptions('stocks_shares'), vanessaStart: '2027-01' }).vanessaStartMonth).toBe(8)
    })
  })

  it('fails with a readable message when an assumption is missing', () => {
    expect(() => loanPlan({ ...base, assumptions: currentAssumptions([], '2026-11-28'), today: '2026-11-28' })).toThrow(/hope_loan_monthly_payment/)
  })

  it('gives combined year-end balances that start at today and hold Vanessa flat past her schedule', () => {
    const p = loanPlan({ ...base, assumptions: assumptions('stocks_shares'), today: '2026-05-20' })
    const y = studentLoanYearEnds(p, 30)
    expect(y).toHaveLength(31)
    expect(y[0]!.toNumber()).toBeCloseTo(97627.969 + 14300, 2)
    expect(y[1]!.toNumber()).toBeLessThan(y[0]!.toNumber())
    expect(y[30]!.toNumber()).toBeGreaterThanOrEqual(0)
  })
})

describe('lump sums set for particular months', () => {
  const run = (overrides: string) => {
    const a = assumptions('stocks_shares')
    a.set('hope_lump_overrides', overrides)
    return loanPlan({ ...base, assumptions: a, today: '2026-05-20' })
  }
  it('replaces a May lump, adds one in another month, and ignores past months and bad entries', () => {
    const usual = run('')
    expect(usual.hope.months[11]!.lump.toNumber()).toBe(10000)
    const skipped = run('{"2027-05":0}')
    expect(skipped.hope.months[11]!.lump.toNumber()).toBe(0)
    expect(skipped.hope.totalInterest.gt(usual.hope.totalInterest)).toBe(true)
    const added = run('{"2027-01":5000}')
    expect(added.hope.months[7]!.lump.toNumber()).toBe(5000)
    expect(added.hope.months[11]!.lump.toNumber()).toBe(10000)
    expect(added.hope.totalInterest.lt(usual.hope.totalInterest)).toBe(true)
    for (const bad of ['{"2025-05":0}', '{"2027-05":-1}', 'not json']) expect(run(bad).hope.totalInterest.toNumber()).toBe(usual.hope.totalInterest.toNumber())
  })
})
