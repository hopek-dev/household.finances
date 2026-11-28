import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

/** gbp = native x rate_to_gbp (FX!tFX RateToGBP). */
export const toGbp = (native: MoneyInput, rateToGbp: MoneyInput): Decimal => money(native).times(rateToGbp)

/** Dashboard USD view: GBP divided by the USD rate_to_gbp. */
export const gbpToUsd = (gbp: MoneyInput, usdRateToGbp: MoneyInput): Decimal => money(gbp).div(usdRateToGbp)

export type RateTable = Record<string, MoneyInput>

export function rateFor(rates: RateTable, currency: string): Decimal {
  const r = rates[currency]
  if (r === undefined) throw new Error(`No FX rate for ${currency}`)
  return money(r)
}
