import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/** A surface. Wide content (tables) scrolls inside it, so a page never scrolls sideways. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('min-w-0 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs sm:p-6', className)} {...props} />
}
