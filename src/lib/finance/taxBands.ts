import Decimal from 'decimal.js'
import { money } from '@/lib/money'
import { TAX_2025_26, type TaxResult, type TaxYearParams } from './tax'

/**
 * England's published figures by tax year (start year). 2026/27 was read from gov.uk/income-tax-rates and the 2026/27
 * rates and thresholds for employers on 29 November 2026; 2025/26 is the same set, as used since the workbook.
 */
export const GOV_UK: Record<number, TaxYearParams> = { 2025: TAX_2025_26, 2026: TAX_2025_26 }

/** How much of one person's taxable income falls in each band: their pay decides this, not the rates. */
export function bandAmounts(p: TaxYearParams, result: Pick<TaxResult, 'taxableIncome'>): { basic: Decimal; higher: Decimal; additional: Decimal } {
  const taxable = result.taxableIncome
  const over = (from: Decimal.Value, to?: Decimal.Value) => Decimal.max(0, (to === undefined ? taxable : Decimal.min(taxable, to)).minus(from))
  return { basic: over(0, money(p.basicLimit)), higher: over(money(p.basicLimit), money(p.higherLimit)), additional: over(money(p.higherLimit)) }
}

/** The names of the figures that differ from what GOV.UK publishes for a year; empty when they match or are not known. */
export function differsFromGovUk(startYear: number, params: TaxYearParams): (keyof TaxYearParams)[] {
  const published = GOV_UK[startYear]
  if (!published) return []
  return (Object.keys(published) as (keyof TaxYearParams)[]).filter((k) => !money(params[k]).eq(published[k]))
}
