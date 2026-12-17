import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface TabDef<K extends string> {
  key: K
  label: string
}

/**
 * An accessible tab bar: role=tablist with roving focus by arrow keys. A highlight slides to the chosen tab. The caller
 * renders the matching panel.
 */
export function Tabs<K extends string>({ tabs, active, onChange, label, children }: { tabs: TabDef<K>[]; active: K; onChange: (k: K) => void; label: string; children?: ReactNode }) {
  const list = useRef<HTMLDivElement>(null)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const [lit, setLit] = useState<{ x: number; w: number } | null>(null)
  const index = tabs.findIndex((t) => t.key === active)

  // Measured after layout, and again whenever the bar changes size (a rotated phone, a wider window).
  useLayoutEffect(() => {
    const place = () => {
      const el = buttons.current[index]
      if (el) setLit({ x: el.offsetLeft, w: el.offsetWidth })
    }
    place()
    const watcher = typeof ResizeObserver === 'undefined' || !list.current ? null : new ResizeObserver(place)
    if (watcher && list.current) watcher.observe(list.current)
    return () => watcher?.disconnect()
  }, [index, tabs.length])

  const move = (from: number, delta: number) => {
    const next = tabs[(from + delta + tabs.length) % tabs.length]
    if (next) onChange(next.key)
  }
  return (
    <div>
      <div ref={list} role="tablist" aria-label={label} className="relative flex gap-1 overflow-x-auto rounded-full bg-black/30 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {lit && (
          <span
            aria-hidden
            className="absolute inset-y-1 left-0 rounded-full bg-slate-200 shadow-md shadow-black/30 transition-[transform,width] duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
            style={{ width: lit.w, transform: `translateX(${lit.x}px)` }}
          />
        )}
        {tabs.map((t, i) => (
          <button
            key={t.key}
            ref={(el) => {
              buttons.current[i] = el
            }}
            id={`tab-${t.key}`}
            role="tab"
            type="button"
            aria-selected={active === t.key}
            aria-controls={`panel-${t.key}`}
            tabIndex={active === t.key ? 0 : -1}
            onClick={() => onChange(t.key)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') move(i, 1)
              if (e.key === 'ArrowLeft') move(i, -1)
            }}
            className={cn(
              'relative min-h-9 shrink-0 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-blue-600',
              active === t.key ? 'text-slate-900' : 'text-slate-600 hover:text-slate-900',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {children}
    </div>
  )
}

export function TabPanel({ id, children }: { id: string; children: ReactNode }) {
  return (
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} className="stagger flex flex-col gap-4 pt-4">
      {children}
    </div>
  )
}
