import { describe, expect, it } from 'vitest'
import { currentAssumptions, numAssumption, pickTaxYear, planTotals, potEmployerMonthly, scheduleMonthLabel, scheduleStartMonth, taxYearOf } from './model'

const a = (key: string, v: number | string, effective_from: string, value_type = 'rate') => ({
  key,
  value_type: typeof v === 'string' ? 'text' : value_type,
  value_numeric: typeof v === 'number' ? v : null,
  value_text: typeof v === 'string' ? v : null,
  effective_from,
})

describe('assumptions', () => {
  const rows = [a('inflation', 0.02, '2026-01-01'), a('inflation', 0.03, '2026-06-01'), a('inflation', 0.04, '2027-01-01'), a('asset_sale_scenario', 'debt_paydown', '2026-01-01')]

  it('uses the latest row effective on or before today', () => {
    const m = currentAssumptions(rows, '2026-11-28')
    expect(numAssumption(m, 'inflation').toNumber()).toBe(0.03)
    expect(m.get('asset_sale_scenario')).toBe('debt_paydown')
  })
  it('ignores rows effective in the future and refuses a missing or text value as a number', () => {
    expect(() => numAssumption(currentAssumptions(rows, '2025-01-01'), 'inflation')).toThrow(/not set/)
    expect(() => numAssumption(currentAssumptions(rows, '2026-11-28'), 'asset_sale_scenario')).toThrow(/not set/)
  })
})

describe('tax year', () => {
  it('starts on 6 April', () => {
    expect(taxYearOf('2026-04-05')).toBe(2025)
    expect(taxYearOf('2026-04-06')).toBe(2026)
    expect(taxYearOf('2026-11-28')).toBe(2026)
    expect(taxYearOf('2027-01-01')).toBe(2026)
  })
  it('falls back to the most recent earlier tax year', () => {
    const rows = [{ start_year: 2024 }, { start_year: 2025 }]
    expect(pickTaxYear(rows, '2026-11-28')?.start_year).toBe(2025)
    expect(pickTaxYear(rows, '2024-05-01')?.start_year).toBe(2024)
    expect(pickTaxYear(rows, '2020-05-01')).toBeUndefined()
  })
})

describe('plan totals and schedules', () => {
  it('derives annual net savings and monthly expenses from the plan', () => {
    const t = planTotals([
      { kind: 'income', plan_annual: 105098.04 },
      { kind: 'expense', plan_annual: 75464.9 },
      { kind: 'expense', plan_annual: 132 },
    ])
    expect(t.annualNetSavings.toNumber()).toBeCloseTo(29501.14, 6)
    expect(t.monthlyExpenses.toNumber()).toBeCloseTo(6299.741667, 5)
  })
  it('starts schedules the month after today', () => {
    expect(scheduleStartMonth('2026-11-28')).toBe('2026-12')
    expect(scheduleStartMonth('2026-12-31')).toBe('2027-01')
    expect(scheduleMonthLabel('2026-12', 1)).toBe('2026-12')
    expect(scheduleMonthLabel('2026-12', 7)).toBe('2027-06')
  })
  it('derives the employer pension from a percentage of base salary when set (D8)', () => {
    expect(potEmployerMonthly({ employer_pct_of_base: 0.125, employer_monthly: 1432.29 }, 137500).toNumber()).toBeCloseTo(1432.2917, 4)
    expect(potEmployerMonthly({ employer_pct_of_base: null, employer_monthly: 50 }, 137500).toNumber()).toBe(50)
  })
})
