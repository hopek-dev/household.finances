import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

/**
 * Future value with payments at the end of each period (Excel FV with negated pv and pmt):
 * pv(1+r)^n + pmt((1+r)^n - 1)/r. `rate` is per period.
 */
export function fv(rate: MoneyInput, periods: number, pmt: MoneyInput, pv: MoneyInput): Decimal {
  const r = money(rate)
  if (r.isZero()) return money(pv).plus(money(pmt).times(periods))
  const g = r.plus(1).pow(periods)
  return money(pv).times(g).plus(money(pmt).times(g.minus(1)).div(r))
}

/** Compound a balance for `months` at an annual rate, monthly compounding. */
export function compound(balance: MoneyInput, annualRate: MoneyInput, months: number): Decimal {
  return money(balance).times(money(annualRate).div(12).plus(1).pow(months))
}
