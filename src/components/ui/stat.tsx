import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** A headline figure: label, value and an optional line of context. */
export function Stat({ label, value, sub, icon: Icon, className }: { label: string; value: ReactNode; sub?: ReactNode; icon?: LucideIcon; className?: string }) {
  return (
    <div className={cn('min-w-0 rounded-2xl border border-white/8 bg-surface/90 p-4 shadow-lg shadow-black/20', className)}>
      <p className="flex items-center justify-between gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
        {Icon && <Icon aria-hidden className="size-4 shrink-0 text-slate-400" />}
      </p>
      <p className="mt-2 text-xl font-semibold tracking-tight break-words sm:text-2xl">{value}</p>
      {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
    </div>
  )
}
