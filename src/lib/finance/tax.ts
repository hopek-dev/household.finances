import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

/** One row of `tax_years`. Rates are parameters, not hard-coded (the workbook hard-coded them). */
export interface TaxYearParams {
  personalAllowance: MoneyInput
  paTaperThreshold: MoneyInput
  basicLimit: MoneyInput
  higherLimit: MoneyInput
  basicRate: MoneyInput
  higherRate: MoneyInput
  additionalRate: MoneyInput
  niPrimaryThreshold: MoneyInput
  niUpperEarnings: MoneyInput
  niMainRate: MoneyInput
  niUpperRate: MoneyInput
}

/** England 2025/26, Tax Calculator!B6:B17. */
export const TAX_2025_26: TaxYearParams = {
  personalAllowance: 12570,
  paTaperThreshold: 100000,
  basicLimit: 37700,
  higherLimit: 125140,
  basicRate: 0.2,
  higherRate: 0.4,
  additionalRate: 0.45,
  niPrimaryThreshold: 12570,
  niUpperEarnings: 50270,
  niMainRate: 0.08,
  niUpperRate: 0.02,
}

export interface TaxInput {
  salary: MoneyInput
  bonus: MoneyInput
  /** Monthly salary sacrifice (e.g. pension); applied x12. */
  salarySacrificeMonthly?: MoneyInput
  bonusSacrifice?: MoneyInput
}

export interface TaxResult {
  /** Salary + bonus less sacrifice. */
  taxablePay: Decimal
  adjustedPersonalAllowance: Decimal
  taxableIncome: Decimal
  incomeTax: { basic: Decimal; higher: Decimal; additional: Decimal; total: Decimal }
  ni: { main: Decimal; upper: Decimal; total: Decimal }
  salaryOnly: { taxablePay: Decimal; incomeTax: Decimal; ni: Decimal }
  netSalary: Decimal
  /** Marginal income tax + NI attributable to the bonus. */
  bonusTaxAndNi: Decimal
  netBonus: Decimal
  impliedBonusRate: Decimal
  netAnnual: Decimal
  netMonthly: Decimal
  /** Income tax + NI on salary and bonus together (after sacrifice). */
  totalTaxAndNi: Decimal
}

const max0 = (d: Decimal) => Decimal.max(0, d)

function adjustedAllowance(p: TaxYearParams, taxablePay: Decimal): Decimal {
  const pa = money(p.personalAllowance)
  const reduction = Decimal.min(pa, max0(taxablePay.minus(p.paTaperThreshold)).div(2))
  return max0(pa.minus(reduction))
}

function incomeTaxOn(p: TaxYearParams, taxablePay: Decimal) {
  const taxable = max0(taxablePay.minus(adjustedAllowance(p, taxablePay)))
  const basic = Decimal.min(taxable, p.basicLimit).times(p.basicRate)
  const higher = max0(Decimal.min(taxable.minus(p.basicLimit), money(p.higherLimit).minus(p.basicLimit))).times(p.higherRate)
  const additional = max0(taxable.minus(p.higherLimit)).times(p.additionalRate)
  return { taxable, basic, higher, additional, total: basic.plus(higher).plus(additional) }
}

function niOn(p: TaxYearParams, taxablePay: Decimal) {
  const band = money(p.niUpperEarnings).minus(p.niPrimaryThreshold)
  const main = max0(Decimal.min(taxablePay.minus(p.niPrimaryThreshold), band)).times(p.niMainRate)
  const upper = max0(taxablePay.minus(p.niUpperEarnings)).times(p.niUpperRate)
  return { main, upper, total: main.plus(upper) }
}

/**
 * UK income tax and employee NI for one person (Tax Calculator!G/K). One function for everyone
 * and every projection year (workbook-logic.md D1). NI is charged on pay after sacrifice.
 */
export function computeTax(p: TaxYearParams, input: TaxInput): TaxResult {
  const salary = money(input.salary)
  const bonus = money(input.bonus)
  const sacrificed = money(input.salarySacrificeMonthly ?? 0).times(12)
  const bonusSacrifice = money(input.bonusSacrifice ?? 0)

  const taxablePay = salary.plus(bonus).minus(sacrificed).minus(bonusSacrifice)
  const it = incomeTaxOn(p, taxablePay)
  const ni = niOn(p, taxablePay)

  const salaryTaxable = salary.minus(sacrificed)
  const salaryIt = incomeTaxOn(p, salaryTaxable)
  const salaryNi = niOn(p, salaryTaxable)
  const netSalary = salaryTaxable.minus(salaryIt.total).minus(salaryNi.total)

  const bonusTaxAndNi = it.total.minus(salaryIt.total).plus(ni.total.minus(salaryNi.total))
  const bonusAfterSacrifice = bonus.minus(bonusSacrifice)
  const netBonus = bonusAfterSacrifice.minus(bonusTaxAndNi)

  return {
    taxablePay,
    adjustedPersonalAllowance: adjustedAllowance(p, taxablePay),
    taxableIncome: it.taxable,
    incomeTax: { basic: it.basic, higher: it.higher, additional: it.additional, total: it.total },
    ni,
    salaryOnly: { taxablePay: salaryTaxable, incomeTax: salaryIt.total, ni: salaryNi.total },
    netSalary,
    bonusTaxAndNi,
    netBonus,
    impliedBonusRate: bonusAfterSacrifice.isZero() ? money(0) : bonusTaxAndNi.div(bonusAfterSacrifice),
    netAnnual: netSalary.plus(netBonus),
    netMonthly: netSalary.div(12),
    totalTaxAndNi: it.total.plus(ni.total),
  }
}

/** Effective rate = (income tax + NI) / gross. Gross is salary + bonus before any sacrifice. */
export function effectiveRate(totalTaxAndNi: MoneyInput, gross: MoneyInput): Decimal {
  const g = money(gross)
  return g.isZero() ? money(0) : money(totalTaxAndNi).div(g)
}
