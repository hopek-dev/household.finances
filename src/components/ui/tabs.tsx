import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export interface TabDef<K extends string> {
  key: K
  label: string
}

/** An accessible tab bar: role=tablist with roving focus by arrow keys. The caller renders the matching panel. */
export function Tabs<K extends string>({ tabs, active, onChange, label, children }: { tabs: TabDef<K>[]; active: K; onChange: (k: K) => void; label: string; children?: ReactNode }) {
  const move = (from: number, delta: number) => {
    const next = tabs[(from + delta + tabs.length) % tabs.length]
    if (next) onChange(next.key)
  }
  return (
    <div>
      <div role="tablist" aria-label={label} className="flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map((t, i) => (
          <button
            key={t.key}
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
              '-mb-px rounded-t-md border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-slate-900',
              active === t.key ? 'border-slate-200 border-b-slate-50 bg-slate-50 text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900',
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
    <div role="tabpanel" id={`panel-${id}`} aria-labelledby={`tab-${id}`} className="flex flex-col gap-4 pt-4">
      {children}
    </div>
  )
}
