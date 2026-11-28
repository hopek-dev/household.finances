import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

export interface PensionPot {
  value: MoneyInput
  yourMonthly: MoneyInput
  employerMonthly: MoneyInput
  yearsToRetirement: number
  /** Annual growth, compounded monthly. */
  growth: MoneyInput
  /** Annual growth of contributions. */
  contributionGrowth: MoneyInput
}

/** Employer contribution per month = employer % x base salary / 12 (workbook-logic.md D8). */
export const employerMonthly = (pct: MoneyInput, baseSalary: MoneyInput): Decimal => money(pct).times(baseSalary).div(12)

/**
 * Projected pot at retirement (Pensions!I): the pot compounds monthly, and each year's 12 monthly
 * contributions (growing by `contributionGrowth` a year) compound with it.
 *
 *   D a^n + 12c (a^n - b^n)/(a - b),   a = (1 + h/12)^12,  b = 1 + g
 *
 * When a = b the quotient has the limit n a^(n-1), where the workbook formula divides by zero.
 */
export function projectPension(p: PensionPot): Decimal {
  const n = p.yearsToRetirement
  const a = money(p.growth).div(12).plus(1).pow(12)
  const b = money(p.contributionGrowth).plus(1)
  const annualContribution = money(p.yourMonthly).plus(p.employerMonthly).times(12)
  const growthFactor = a.pow(n)
  const series = a.eq(b) ? (n === 0 ? money(0) : a.pow(n - 1).times(n)) : growthFactor.minus(b.pow(n)).div(a.minus(b))
  return money(p.value).times(growthFactor).plus(annualContribution.times(series))
}
