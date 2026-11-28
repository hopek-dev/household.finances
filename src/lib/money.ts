import Decimal from 'decimal.js'

Decimal.set({ precision: 40, rounding: Decimal.ROUND_HALF_EVEN })

export type MoneyInput = Decimal.Value

export const money = (v: MoneyInput) => new Decimal(v)

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' })

/** Formats a monetary value as UK pounds, e.g. £1,234.50. Arithmetic stays in Decimal until display. */
export function formatGBP(v: MoneyInput): string {
  return gbp.format(new Decimal(v).toDecimalPlaces(2).toNumber())
}

/** Formats a native-currency amount, e.g. formatMoney(131645.05, 'USD') -> US$131,645.05. */
export function formatMoney(v: MoneyInput, currency: string): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(new Decimal(v).toDecimalPlaces(2).toNumber())
}
