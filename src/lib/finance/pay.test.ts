import { describe, expect, it } from 'vitest'
import { computeTax, TAX_2025_26 } from './tax'
import { packageAt, parsePayChanges, payByMonth, payForTaxYear, taxYearMonths, taxYearOfMonth, type IncomeRow } from './pay'

const income: IncomeRow[] = [
  { person: 'Hope', type: 'salary', gross_annual: 60000, salary_sacrifice_monthly: 0, bonus_sacrifice_annual: 0, pay_month: null },
  { person: 'Hope', type: 'bonus', gross_annual: 12000, salary_sacrifice_monthly: 0, bonus_sacrifice_annual: 0, pay_month: 6 },
]
const raise = { person: 'Hope', from: '2026-10', salary: 72000, sacrificeMonthly: 0, bonus: 12000, bonusSacrifice: 0, bonusMonth: 6 }
const year = (changes: (typeof raise)[]) => payForTaxYear(TAX_2025_26, income, changes, 'Hope', 2026)
const sum = (values: { toNumber: () => number }[]) => values.reduce((a, v) => a + v.toNumber(), 0)

describe('pay by UK tax year', () => {
  it('runs April to March', () => {
    expect(taxYearMonths(2026)[0]).toBe('2026-04')
    expect(taxYearMonths(2026)[11]).toBe('2027-03')
    expect([taxYearOfMonth('2026-03'), taxYearOfMonth('2026-04')]).toEqual([2025, 2026])
  })

  it('with no change, is the same as an annual calculation', () => {
    const annual = computeTax(TAX_2025_26, { salary: 60000, bonus: 12000 })
    const y = year([])
    expect(y.result.netAnnual.toNumber()).toBeCloseTo(annual.netAnnual.toNumber(), 4)
    expect(y.months[0]!.netSalary.toNumber()).toBeCloseTo(annual.netSalary.div(12).toNumber(), 4)
    expect(y.months.map((m) => m.netBonus.toNumber()).filter(Boolean)).toHaveLength(1)
    expect(y.months.find((m) => m.month === '2026-06')!.netBonus.toNumber()).toBeCloseTo(annual.netBonus.toNumber(), 4)
  })

  it('takes a new salary from its month, and the months still add up to the year', () => {
    const y = year([raise])
    expect(y.gross.toNumber()).toBeCloseTo(6 * 5000 + 6 * 6000 + 12000, 4)
    expect(y.months.find((m) => m.month === '2026-10')!.netSalary.gt(y.months.find((m) => m.month === '2026-09')!.netSalary)).toBe(true)
    expect(sum(y.months.map((m) => m.netSalary))).toBeCloseTo(y.result.netSalary.toNumber(), 4)
    expect(sum(y.months.map((m) => m.netBonus))).toBeCloseTo(y.result.netBonus.toNumber(), 4)
  })

  it('pays the bonus in the month set, at the figures then in force', () => {
    const moved = { ...raise, from: '2026-05', bonus: 20000, bonusMonth: 12 }
    const y = year([moved])
    expect(y.months.filter((m) => m.netBonus.gt(0)).map((m) => m.month)).toEqual(['2026-12'])
    expect(y.result.taxablePay.toNumber()).toBeCloseTo(5000 + 11 * 6000 + 20000, 4)
  })

  it('reads months from more than one tax year', () => {
    const rows = [{ start_year: 2025, personal_allowance: 12570, pa_taper_threshold: 100000, basic_limit: 37700, higher_limit: 125140, basic_rate: 0.2, higher_rate: 0.4, additional_rate: 0.45, ni_primary_threshold: 12570, ni_upper_earnings: 50270, ni_main_rate: 0.08, ni_upper_rate: 0.02 }]
    const pay = payByMonth(['2027-03', '2027-04'], income, [{ ...raise, from: '2027-04' }], 'Hope', rows)
    expect([pay.get('2027-03')!.salary, pay.get('2027-04')!.salary]).toEqual([60000, 72000])
  })

  it('keeps only changes it can read, in date order', () => {
    const stored = JSON.stringify([{ ...raise, from: '2027-01' }, raise, { ...raise, from: 'soon' }, { ...raise, bonusMonth: 13 }, { person: 'Hope' }])
    expect(parsePayChanges(stored).map((c) => c.from)).toEqual(['2026-10', '2027-01'])
    expect(parsePayChanges('x')).toEqual([])
    expect(packageAt(income, [raise], 'Hope', '2026-09').salary).toBe(60000)
  })
})
