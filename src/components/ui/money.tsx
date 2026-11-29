import { cn } from '@/lib/utils'
import { formatMoney, formatNumber, formatPercent, isNegative, type MoneyInput } from '@/lib/money'

/** The one place negative figures turn red: every negative amount in the app is red and in brackets. */
const NEGATIVE = 'text-red-700'

/** An amount in a currency. Negative amounts are shown in brackets and in red. */
/** `compact` drops the .00 from whole amounts (for dense grids). */
export function Money({ value, currency = 'GBP', compact = false, className }: { value: MoneyInput; currency?: string; compact?: boolean; className?: string }) {
  return <span className={cn(isNegative(value) && NEGATIVE, className)}>{formatMoney(value, currency, { dropZeroCents: compact })}</span>
}

/** A plain number (no currency symbol) with the same rule. */
export function Num({ value, decimals = 2, className }: { value: number | { toNumber(): number }; decimals?: number; className?: string }) {
  const n = typeof value === 'number' ? value : value.toNumber()
  return <span className={cn(formatNumber(n, decimals).startsWith('(') && NEGATIVE, className)}>{formatNumber(n, decimals)}</span>
}

/** A percentage from a fraction (0.05 = 5%) with the same rule. */
export function Percent({ value, decimals = 1, className }: { value: number | { toNumber(): number }; decimals?: number; className?: string }) {
  const n = typeof value === 'number' ? value : value.toNumber()
  return <span className={cn(formatPercent(n, decimals).startsWith('(') && NEGATIVE, className)}>{formatPercent(n, decimals)}</span>
}

/** Wraps text that may be a figure: red when it is in brackets. For places that only have a string. */
export function Signed({ children, className }: { children: string; className?: string }) {
  return <span className={cn(/^\(.*\)$/.test(children) && NEGATIVE, className)}>{children}</span>
}


/** Whole pounds without the symbol, for dense grids whose heading says they are in pounds. */
export function Whole({ value }: { value: MoneyInput }) {
  const n = Math.round(Number(value.toString()))
  const text = Math.abs(n).toLocaleString('en-GB')
  return <span className={cn(n < 0 && NEGATIVE)}>{n < 0 ? `(${text})` : text}</span>
}
