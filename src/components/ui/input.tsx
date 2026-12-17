import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'flex h-10 w-full rounded-xl border border-slate-300 bg-surface px-3 text-sm transition-colors hover:border-slate-400 focus-visible:outline-2 focus-visible:outline-blue-600',
        className,
      )}
      {...props}
    />
  ),
)
Input.displayName = 'Input'
