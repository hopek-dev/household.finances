import { describe, expect, it } from 'vitest'
import { gbpToUsd } from './fx'
import { fv } from './fv'
import { normaliseOwner, summariseNetWorth, type AccountBalance } from './networth'
import { employerMonthly, projectPension } from './pension'
import { computeTax, effectiveRate, TAX_2025_26 } from './tax'

// Cached values from household-finances-v2.xlsx (workbook-logic.md section 5).
const rates = { GBP: 1, USD: 0.7416, GHS: 0.06680400907937828 }

const accounts: AccountBalance[] = [
  { name: 'Hope Student Loan', owner: 'Hope', type: 'liability', currency: 'USD', native: 131645.05 },
  { name: 'Vanessa Student Loan', owner: 'Vanessa', type: 'liability', currency: 'GBP', native: 14300 },
  { name: 'Cash - Joint', owner: 'Joint', type: 'cash', currency: 'GBP', native: 9000 },
  { name: 'Cash - Hope', owner: 'Hope', type: 'cash', currency: 'GBP', native: 0 },
  { name: 'Cash - Vanessa', owner: 'Vanessa', type: 'cash', currency: 'GBP', native: 3000 },
  { name: 'S&S ISA - Hope', owner: 'Hope', type: 'stocks_shares', currency: 'GBP', native: 31401.72 },
  { name: 'S&S ISA - Vanessa', owner: 'Vanessa', type: 'stocks_shares', currency: 'GBP', native: 9787.1 },
  { name: 'S&S - CFD', owner: normaliseOwner('Both'), type: 'stocks_shares', currency: 'GBP', native: 740 },
  { name: 'Pension - BofA', owner: 'Hope', type: 'pension', currency: 'GBP', native: 86000 },
  { name: 'Pension - ICG', owner: 'Hope', type: 'pension', currency: 'GBP', native: 59420 },
  { name: 'Pension - Vanessa', owner: 'Vanessa', type: 'pension', currency: 'GBP', native: 24843.72 },
  { name: 'Primary Home', owner: 'Joint', type: 'property', currency: 'GBP', native: 531000 },
  { name: 'Mortgage', owner: 'Joint', type: 'liability', currency: 'GBP', native: 444000 },
  { name: 'Sojourn Cabins', owner: 'Hope', type: 'other_property', currency: 'GBP', native: 20000 },
  { name: 'MTN Shares', owner: 'Hope', type: 'stocks_shares', currency: 'GHS', native: 175000 },
  { name: 'Ghana Land', owner: 'Hope', type: 'other_property', currency: 'GHS', native: 400000 },
]

describe('net worth', () => {
  const s = summariseNetWorth(accounts, rates)

  it('matches the Dashboard totals', () => {
    expect(s.assets.toNumber()).toBeCloseTo(813604.8452, 4)
    expect(s.liabilities.toNumber()).toBeCloseTo(555927.9691, 4)
    expect(s.netWorth.toNumber()).toBeCloseTo(257676.8761, 4)
    expect(s.investable.toNumber()).toBeCloseTo(65619.5216, 4)
    expect(s.illiquid.toNumber()).toBeCloseTo(747985.3236, 4)
  })

  it('matches the totals by type', () => {
    expect(s.byType.cash.toNumber()).toBe(12000)
    expect(s.byType.stocks_shares.toNumber()).toBeCloseTo(53619.5216, 4)
    expect(s.byType.pension.toNumber()).toBeCloseTo(170263.72, 4)
    expect(s.byType.other_property.toNumber()).toBeCloseTo(46721.6036, 4)
  })

  it('splits by owner and reconciles to the headline once Both maps to Joint (D9)', () => {
    expect(s.byOwner.Hope.netWorth.toNumber()).toBeCloseTo(137606.06, 2)
    expect(s.byOwner.Vanessa.netWorth.toNumber()).toBeCloseTo(23330.82, 2)
    // Workbook: Joint 96,000 and a total £740 short because "Both" matched no owner.
    expect(s.byOwner.Joint.netWorth.toNumber()).toBeCloseTo(96740, 2)
    const total = s.byOwner.Hope.netWorth.plus(s.byOwner.Vanessa.netWorth).plus(s.byOwner.Joint.netWorth)
    expect(total.toNumber()).toBeCloseTo(s.netWorth.toNumber(), 6)
  })

  it('converts to USD at the USD rate', () => {
    expect(gbpToUsd(s.netWorth, rates.USD).toNumber()).toBeCloseTo(347460.73, 1)
  })
})

describe('tax', () => {
  const hope = computeTax(TAX_2025_26, { salary: 137500, bonus: 50000, bonusSacrifice: 5000 })

  it('matches the detailed Hope calculation', () => {
    expect(hope.taxablePay.toNumber()).toBe(182500)
    expect(hope.adjustedPersonalAllowance.toNumber()).toBe(0)
    expect(hope.incomeTax.basic.toNumber()).toBe(7540)
    expect(hope.incomeTax.higher.toNumber()).toBe(34976)
    expect(hope.incomeTax.additional.toNumber()).toBe(25812)
    expect(hope.incomeTax.total.toNumber()).toBe(68328)
    expect(hope.ni.total.toNumber()).toBeCloseTo(5660.6, 6)
    expect(hope.salaryOnly.incomeTax.toNumber()).toBe(48078)
    expect(hope.salaryOnly.ni.toNumber()).toBeCloseTo(4760.6, 6)
    expect(hope.netSalary.toNumber()).toBeCloseTo(84661.4, 6)
    expect(hope.bonusTaxAndNi.toNumber()).toBeCloseTo(21150, 6)
    expect(hope.netBonus.toNumber()).toBeCloseTo(23850, 6)
    expect(hope.impliedBonusRate.toNumber()).toBeCloseTo(0.47, 10)
    expect(hope.netAnnual.toNumber()).toBeCloseTo(108511.4, 6)
    expect(hope.netMonthly.toNumber()).toBeCloseTo(7055.1167, 4)
  })

  it('returns zeros for Vanessa', () => {
    const v = computeTax(TAX_2025_26, { salary: 0, bonus: 0 })
    expect(v.totalTaxAndNi.toNumber()).toBe(0)
    expect(v.netAnnual.toNumber()).toBe(0)
    expect(v.impliedBonusRate.toNumber()).toBe(0)
  })

  it('reproduces the legacy household figure (no sacrifice) that the Dashboard showed', () => {
    const legacy = computeTax(TAX_2025_26, { salary: 137500, bonus: 50000 })
    expect(legacy.totalTaxAndNi.toNumber()).toBeCloseTo(76338.6, 6)
    expect(effectiveRate(legacy.totalTaxAndNi, 187500).toNumber()).toBeCloseTo(0.4071392, 7)
  })

  it('uses the sacrifice-aware figure for the effective rate (D1)', () => {
    expect(hope.totalTaxAndNi.toNumber()).toBeCloseTo(73988.6, 6)
    expect(effectiveRate(hope.totalTaxAndNi, 187500).toNumber()).toBeCloseTo(0.39460587, 7)
  })

  it('tapers the personal allowance between 100k and 125,140', () => {
    const r = computeTax(TAX_2025_26, { salary: 110000, bonus: 0 })
    expect(r.adjustedPersonalAllowance.toNumber()).toBe(7570)
  })
})

describe('pension projection', () => {
  const base = { yourMonthly: 0, yearsToRetirement: 15, growth: 0.1, contributionGrowth: 0.05 }

  it('matches the Pensions tab', () => {
    expect(projectPension({ ...base, value: 86000, employerMonthly: 0 }).toNumber()).toBeCloseTo(383037.0814, 4)
    expect(projectPension({ ...base, value: 59420, employerMonthly: 1432.29 }).toNumber()).toBeCloseTo(1010728.0863, 4)
    expect(projectPension({ ...base, value: 24843.72, employerMonthly: 0 }).toNumber()).toBeCloseTo(110651.9302, 4)
  })

  it('derives the employer contribution from a percentage of base salary', () => {
    expect(employerMonthly(0.125, 137500).toNumber()).toBeCloseTo(1432.2917, 4)
    const derived = projectPension({ ...base, value: 59420, employerMonthly: employerMonthly(0.125, 137500) })
    expect(Math.abs(derived.toNumber() - 1010728.0863)).toBeLessThan(0.01 * 12 * 40)
  })

  it('handles contribution growth equal to the annual pot growth', () => {
    const a = (1 + 0.1 / 12) ** 12
    const exact = projectPension({ ...base, value: 0, yourMonthly: 100, employerMonthly: 0, contributionGrowth: a - 1 })
    const near = projectPension({ ...base, value: 0, yourMonthly: 100, employerMonthly: 0, contributionGrowth: a - 1 + 1e-9 })
    expect(exact.toNumber()).toBeCloseTo(near.toNumber(), 2)
  })
})

describe('fv', () => {
  it('is an ordinary annuity with payments at period end', () => {
    expect(fv(0.01, 12, 100, 1000).toNumber()).toBeCloseTo(1126.8250 + 1268.2503, 3)
    expect(fv(0, 12, 100, 1000).toNumber()).toBe(2200)
  })
})
