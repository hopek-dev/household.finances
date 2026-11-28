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
const assumptions = (scenario: string) =>
  currentAssumptions([...rows, { key: 'asset_sale_scenario', value_type: 'text', value_numeric: null, value_text: scenario, effective_from: '2026-01-01' }], '2026-11-28')

const base = { hopeLoan1Gbp: 64936.19 * usd, hopeLoan2Gbp: 66708.86 * usd, vanessaGbp: 14300, sales: [{ proceeds: 26721.6, sale_month: 6 }] }

describe('loanPlan', () => {
  it('reproduces the workbook schedules when the schedule starts in June (first May is month 12)', () => {
    const p = loanPlan({ ...base, assumptions: assumptions('stocks_shares'), today: '2026-05-20' })
    expect(p.start).toBe('2026-06')
    expect(p.firstLumpMonth).toBe(12)
    expect(p.scenario).toBe('stocks_shares')
    expect(p.hope.monthsToPayoff).toBe(48)
    expect(p.hope.totalInterest.toNumber()).toBeCloseTo(10405.238, 3)
    expect(p.vanessa?.months[47]?.principal.toNumber()).toBeGreaterThan(0)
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

  it('clearing Hope earlier starts Vanessa paying earlier', () => {
    const input = { ...base, assumptions: assumptions('stocks_shares'), today: '2026-05-20' }
    const firstPaying = (p: ReturnType<typeof loanPlan>) => p.vanessa!.months.findIndex((m) => m.principal.gt(0))
    expect(firstPaying(loanPlan({ ...input, hopeMonthly: 3000 }))).toBeLessThan(firstPaying(loanPlan(input)))
    expect(loanPlan({ ...input, vanessaMonthly: 400 }).vanessa!.months.findIndex((m) => m.closing.isZero())).toBeLessThan(loanPlan(input).vanessa!.months.findIndex((m) => m.closing.isZero()))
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
