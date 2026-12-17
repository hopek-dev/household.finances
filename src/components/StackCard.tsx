import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { BigAmount } from '@/components/BigAmount'
import type { Brand } from '@/lib/brand'
import { cn } from '@/lib/utils'
import type { MoneyInput } from '@/lib/money'

/**
 * One card in a stack, like a wallet: each card overlaps the one before it, so only the top band of the earlier cards
 * shows. Pressing a card opens it where it is, and the cards below slide down to make room.
 */
export function StackCard({
  id,
  index,
  last,
  brand,
  badge,
  title,
  subtitle,
  amount,
  currency = 'GBP',
  note,
  footer,
  open = false,
  onToggle,
  children,
}: {
  id: string
  /** Its place in the stack, for the entrance delay. */
  index: number
  last: boolean
  brand: Brand
  badge?: ReactNode
  title: string
  subtitle?: ReactNode
  amount: MoneyInput | null
  currency?: string
  /** A small line under the amount. */
  note?: ReactNode
  /** The part of the card that only shows once it is the top of the stack, or open. */
  footer?: ReactNode
  open?: boolean
  onToggle?: () => void
  children?: ReactNode
}) {
  const ink = brand.dark ? 'text-[#0d2a02]' : 'text-white'
  const quiet = brand.dark ? 'text-[#0d2a02]/70' : 'text-white/75'
  return (
    <li
      aria-label={title}
      className={cn('stack-card rounded-[1.75rem] shadow-[0_-6px_18px_rgb(0_0_0/0.35)] first:mt-0', !last && 'pb-9', ink)}
      style={{ background: brand.background, animationDelay: `${index * 70}ms`, zIndex: index + 1, marginTop: index === 0 ? 0 : '-2rem', '--i': index } as CSSProperties}
    >
      <button
        type="button"
        id={`stack-${id}`}
        aria-expanded={open}
        aria-controls={`stack-body-${id}`}
        onClick={onToggle}
        className="flex w-full items-start gap-3 rounded-[1.75rem] px-5 pt-4 pb-3 text-left focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
      >
        <span aria-hidden className={cn('grid size-10 shrink-0 place-items-center rounded-full text-sm font-bold', brand.dark ? 'bg-[#0d2a02]/15' : 'bg-white/20')}>
          {badge ?? brand.mark}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base leading-tight font-semibold">{title}</span>
          {subtitle && <span className={cn('block truncate text-xs', quiet)}>{subtitle}</span>}
        </span>
        <span className="shrink-0 text-right">
          <span className="block text-[1.7rem] leading-none font-semibold tracking-tight">
            {amount === null ? '—' : <BigAmount value={amount} currency={currency} negativeClass={brand.dark ? 'text-[#7a0f0f]' : 'text-red-200'} />}
          </span>
          {note && <span className={cn('mt-1 block text-xs', quiet)}>{note}</span>}
        </span>
      </button>
      {footer && <div className={cn('px-5 pb-3 text-xs', quiet)}>{footer}</div>}
      <div id={`stack-body-${id}`} role="region" aria-labelledby={`stack-${id}`} className="stack-body" data-open={open}>
        <div className="stack-body-inner">
          <div className="mx-3 mb-3 rounded-2xl bg-surface p-4 text-slate-900 shadow-inner shadow-black/30">{children}</div>
        </div>
      </div>
    </li>
  )
}

/**
 * The cards of one stack. As the page scrolls, each card sticks near the top once it gets there, so the cards pile up
 * like a wallet; those already covered shrink and dim a little for each card on top of them.
 */
export function Stack({ label, children }: { label: string; children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    const ul = list.current
    if (!ul) return
    let frame = 0
    const update = () => {
      frame = 0
      const cards = [...ul.children] as HTMLElement[]
      const stuck = cards.map((el) => {
        const style = getComputedStyle(el)
        return style.position === 'sticky' && el.getBoundingClientRect().top <= parseFloat(style.top) + 1
      })
      cards.forEach((el, i) => el.style.setProperty('--depth', String(Math.min(4, stuck.slice(i + 1).filter(Boolean).length))))
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    update()
    return () => {
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [])
  return (
    <ul ref={list} aria-label={label} className="flex flex-col">
      {children}
    </ul>
  )
}
