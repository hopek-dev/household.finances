import Decimal from 'decimal.js'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN })

export type MoneyInput = Decimal.Value

export const money = (v: MoneyInput) => new Decimal(v)

/** True when the amount, as displayed (2 decimal places), is below zero: -0.004 shows as 0.00 and is not negative. */
export function isNegative(v: MoneyInput): boolean {
  return new Decimal(v).toDecimalPlaces(2).isNegative() && !new Decimal(v).toDecimalPlaces(2).isZero()
}

/**
 * Accounting style: a negative amount is shown in brackets, e.g. (£1,234.50), never with a minus sign.
 * Colour is added by the `Money` component; this function is for text.
 */
export function formatMoney(v: MoneyInput, currency: string, opts: { dropZeroCents?: boolean } = {}): string {
  const d = new Decimal(v).toDecimalPlaces(2)
  const whole = opts.dropZeroCents && d.isInteger()
  const text = new Intl.NumberFormat('en-GB', { style: 'currency', currency, ...(whole ? { minimumFractionDigits: 0, maximumFractionDigits: 0 } : {}) }).format(d.abs().toNumber())
  return isNegative(v) ? `(${text})` : text
}

/** Formats a monetary value as UK pounds, e.g. £1,234.50 or (£1,234.50). Arithmetic stays in Decimal until display. */
export const formatGBP = (v: MoneyInput): string => formatMoney(v, 'GBP')

/** A plain number with fixed decimals, negatives in brackets: 12.5 -> 12.50, -12.5 -> (12.50). */
export function formatNumber(v: number | Decimal, decimals = 2): string {
  const d = new Decimal(v).toDecimalPlaces(decimals)
  const text = d.abs().toFixed(decimals)
  return d.isNegative() && !d.isZero() ? `(${text})` : text
}

/** A percentage from a fraction, negatives in brackets: 0.0512 -> 5.1%, -0.02 -> (2.0%). */
export function formatPercent(fraction: number | Decimal, decimals = 1): string {
  const d = new Decimal(fraction).times(100).toDecimalPlaces(decimals)
  const text = `${d.abs().toFixed(decimals)}%`
  return d.isNegative() && !d.isZero() ? `(${text})` : text
}

/** Short pound amounts for chart axes: £250k, £1.2m, and (£300k) for negatives. */
export function formatCompactGBP(v: number): string {
  const abs = Math.abs(v)
  const text = abs >= 1e6 ? `£${(abs / 1e6).toFixed(1)}m` : `£${Math.round(abs / 1000)}k`
  return v < 0 && Math.round(abs / 1000) !== 0 ? `(${text})` : text
}
