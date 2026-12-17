import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { BigAmount } from '@/components/BigAmount'
import type { MoneyInput } from '@/lib/money'
import { cn } from '@/lib/utils'

/** Colours that give a page its own identity. */
const TONES = {
  blue: ['#2f6fe4', '#5b3fd1'],
  green: ['#0fa87e', '#0a5f86'],
  violet: ['#7c5cff', '#3d2a99'],
  amber: ['#d98a2b', '#8f3f14'],
  teal: ['#14b8a6', '#0e5e8a'],
  rose: ['#d4506f', '#6a2a6a'],
} as const
export type Tone = keyof typeof TONES

/** The page's lead figure on a large coloured card, like the balance at the top of a banking app. */
export function Hero({
  label,
  tone = 'blue',
  amount,
  currency = 'GBP',
  value,
  sub,
  aside,
  className,
}: {
  label: string
  tone?: Tone
  /** A money figure, shown with its pence smaller. Or give `value` for anything else. */
  amount?: MoneyInput
  currency?: string
  value?: ReactNode
  sub?: ReactNode
  /** Something to the right of the figure on a wide screen. */
  aside?: ReactNode
  className?: string
}) {
  const [from, to] = TONES[tone]
  return (
    <section
      aria-label={label}
      className={cn('rise relative overflow-hidden rounded-[2rem] p-6 text-white shadow-xl shadow-black/30 sm:p-8', className)}
      style={{ background: `linear-gradient(135deg, ${from} 0%, ${to} 100%)` }}
    >
      <div aria-hidden className="absolute -top-16 -right-10 size-56 rounded-full bg-white/10 blur-2xl" />
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-white/75">{label}</p>
          <p className="mt-1 text-[2.4rem] leading-tight font-semibold tracking-tight break-words sm:text-5xl">
            {amount !== undefined ? <BigAmount value={amount} currency={currency} negativeClass="text-red-200" /> : value}
          </p>
          {sub && <p className="mt-1 text-sm text-white/75 [&_span]:text-inherit">{sub}</p>}
        </div>
        {aside && <div className="text-sm text-white/85 [&_span]:text-inherit">{aside}</div>}
      </div>
    </section>
  )
}

/** A headline figure: label, value and an optional line of context. */
export function Stat({ label, value, sub, icon: Icon, tint, className }: { label: string; value: ReactNode; sub?: ReactNode; icon?: LucideIcon; tint?: string; className?: string }) {
  return (
    <div className={cn('rise min-w-0 rounded-3xl border border-white/8 bg-surface/90 p-4 shadow-lg shadow-black/20', className)}>
      <p className="flex items-center justify-between gap-2 text-xs font-medium tracking-wide text-slate-500 uppercase">
        {label}
        {Icon && (
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-white/8" style={tint ? { background: `${tint}26`, color: tint } : undefined}>
            <Icon className="size-4" />
          </span>
        )}
      </p>
      <p className="mt-2 text-xl font-semibold tracking-tight break-words sm:text-2xl">{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </div>
  )
}

const COLUMNS = { 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4', 5: 'sm:grid-cols-3 xl:grid-cols-5' } as const

/** A row of Stats: swiped along on a phone, a grid from a tablet up. */
export function StatStrip({ children, columns = 4, className }: { children: ReactNode; columns?: keyof typeof COLUMNS; className?: string }) {
  return (
    <div
      role="group"
      className={cn(
        '-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 [scrollbar-width:none] *:shrink-0 *:basis-[72%] *:snap-start [&::-webkit-scrollbar]:hidden',
        'sm:mx-0 sm:grid sm:overflow-visible sm:px-0 sm:*:basis-auto',
        COLUMNS[columns],
        className,
      )}
    >
      {children}
    </div>
  )
}
