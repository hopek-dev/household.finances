import { formatMoney, type MoneyInput } from '@/lib/money'
import { cn } from '@/lib/utils'

/**
 * A headline amount with the pence smaller than the pounds, as on a banking card: £1,081.75. A negative amount keeps its
 * brackets (the rule everywhere in the app) and takes `negativeClass`, red by default.
 */
export function BigAmount({ value, currency = 'GBP', className, negativeClass = 'text-red-700' }: { value: MoneyInput; currency?: string; className?: string; negativeClass?: string }) {
  const text = formatMoney(value, currency)
  const negative = text.startsWith('(')
  const dot = text.lastIndexOf('.')
  const close = negative ? ')' : ''
  const head = dot < 0 ? text : text.slice(0, dot)
  const pence = dot < 0 ? '' : text.slice(dot, dot + 3)
  return (
    <span className={cn('tabular-nums', negative && negativeClass, className)}>
      {head}
      {pence && <span className="text-[0.6em] font-medium opacity-80">{pence}</span>}
      {close}
    </span>
  )
}
