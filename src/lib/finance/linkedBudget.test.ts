import Decimal from 'decimal.js'
import { describe, expect, it } from 'vitest'
import { effectiveBudget, linkedBudget, parseBudgetOverrides, type BudgetLinkInput } from './linkedBudget'

const taxYear = { start_year: 2025, personal_allowance: 12570, pa_taper_threshold: 100000, basic_limit: 37700, higher_limit: 125140, basic_rate: 0.2, higher_rate: 0.4, additional_rate: 0.45, ni_primary_threshold: 12570, ni_upper_earnings: 50270, ni_main_rate: 0.08, ni_upper_rate: 0.02 }
const input: BudgetLinkInput = {
  year: 2027,
  categories: ['Salary - Hope', 'Bonus - Hope', 'Student Loan Repayment', 'Mortgage'].map((name) => ({ id: name, name })),
  income: [
    { person: 'Hope', type: 'salary', gross_annual: 137500, salary_sacrifice_monthly: 0, bonus_sacrifice_annual: 0, pay_month: null },
    { person: 'Hope', type: 'bonus', gross_annual: 50000, salary_sacrifice_monthly: 0, bonus_sacrifice_annual: 5000, pay_month: 6 },
  ],
  taxYears: [taxYear],
  assumptions: new Map<string, Decimal | string>([
    ['hope_loan_monthly_payment', new Decimal(1500)],
    ['hope_loan_annual_lump', new Decimal(10000)],
    ['vanessa_loan_monthly_payment', new Decimal(170)],
    ['vanessa_loan_start', '2027-11'],
    ['hope_lump_overrides', '{"2027-01":2000}'],
  ]),
}

describe('linked budget lines', () => {
  const linked = linkedBudget(input)
  it('takes take-home pay from the income figures, the bonus in its pay month', () => {
    expect(linked.get('Salary - Hope')!.get('2027-01')!.toNumber()).toBeCloseTo((137500 - 48078 - 4760.6) / 12, 2)
    expect(linked.get('Bonus - Hope')!.get('2027-06')!.toNumber()).toBeCloseTo(23850, 2)
    expect(linked.get('Bonus - Hope')!.get('2027-05')!.toNumber()).toBe(0)
  })
  it('adds the May lump, hand-set lumps and Vanessa from her start month to the loan repayments', () => {
    const loan = linked.get('Student Loan Repayment')!
    expect(['2027-01', '2027-02', '2027-05', '2027-11'].map((m) => loan.get(m)!.toNumber())).toEqual([3500, 1500, 11500, 1670])
    expect(linked.has('Mortgage')).toBe(false)
  })
  it('uses the linked amount unless the line was typed over for that year', () => {
    const stored = [
      { category_id: 'Student Loan Repayment', plan_annual: 18000 },
      { category_id: 'Mortgage', plan_annual: 26000 },
    ]
    const auto = effectiveBudget(2027, stored, linked, new Set())
    expect(auto.get('Student Loan Repayment')!.plan_annual).toBe(18000 + 10000 + 2000 + 340)
    expect(auto.get('Mortgage')).toMatchObject({ plan_annual: 26000, linked: false })
    const typed = effectiveBudget(2027, stored, linked, parseBudgetOverrides('["2027|Student Loan Repayment"]'))
    expect(typed.get('Student Loan Repayment')).toEqual({ category_id: 'Student Loan Repayment', plan_annual: 18000, linked: true })
    expect(parseBudgetOverrides('x').size).toBe(0)
  })
})
