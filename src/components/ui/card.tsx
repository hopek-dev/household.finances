import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

/** A surface. Wide content (tables) scrolls inside it, so a page never scrolls sideways. */
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('min-w-0 overflow-x-auto rounded-2xl border border-white/8 bg-surface/90 p-4 shadow-lg shadow-black/20 sm:p-6', className)} {...props} />
}
