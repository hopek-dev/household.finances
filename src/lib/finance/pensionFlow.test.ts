import { describe, expect, it } from 'vitest'
import { pensionContributions, shareOf } from './pensionFlow'
import type { IncomeRow } from './pay'

const income: IncomeRow[] = [{ person: 'Hope', type: 'salary', gross_annual: 120000, salary_sacrifice_monthly: 0, bonus_sacrifice_annual: 0, pay_month: null }]
const months = ['2026-01', '2026-02', '2026-03']
const pots = [
  { owner: 'Hope', your_monthly: 100, employer_monthly: 0, employer_pct_of_base: 0.1 },
  { owner: 'Vanessa', your_monthly: 50, employer_monthly: 25, employer_pct_of_base: null },
]

describe('pension contributions for a period', () => {
  it('adds yours and the employer’s for every month', () => {
    // Hope: 100 + 10% of 10,000 a month = 1,100; Vanessa: 75. Three months.
    expect(pensionContributions(pots, income, [], months).toNumber()).toBe((1100 + 75) * 3)
    expect(pensionContributions(pots, income, [], []).toNumber()).toBe(0)
  })

  it('follows a pay change from its month', () => {
    const raise = { person: 'Hope', from: '2026-03', salary: 240000, sacrificeMonthly: 0, bonus: 0, bonusSacrifice: 0, bonusMonth: 6 }
    // March: 100 + 10% of 20,000 = 2,100.
    expect(pensionContributions(pots, income, [raise], months).toNumber()).toBe(1175 + 1175 + (2100 + 75))
  })
})

describe('a share of something', () => {
  it('is zero rather than an error when there is nothing to divide by', () => {
    expect(shareOf(5, 20).toNumber()).toBe(0.25)
    expect(shareOf(5, 0).toNumber()).toBe(0)
  })
})
