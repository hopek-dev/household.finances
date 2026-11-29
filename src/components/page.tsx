import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { TabPanel, Tabs, type TabDef } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

/** The top of every page: its name, a line on what it is for, and its main actions. */
export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1>{title}</h1>
        {description && <p className="mt-1 max-w-3xl text-sm text-slate-500">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}

/** Splits a long page into views. The view is in the address (`?tab=`), so it can be linked to and survives a refresh. */
export function usePageTab<K extends string>(tabs: readonly TabDef<K>[]): [K, (k: K) => void] {
  const [params, setParams] = useSearchParams()
  const asked = params.get('tab')
  const active = tabs.find((t) => t.key === asked)?.key ?? tabs[0]!.key
  const set = (key: K) => {
    const next = new URLSearchParams(params)
    next.set('tab', key)
    setParams(next, { replace: true })
  }
  return [active, set]
}

export function PageTabs<K extends string>({ tabs, active, onChange, label, children }: { tabs: readonly TabDef<K>[]; active: K; onChange: (k: K) => void; label: string; children: ReactNode }) {
  return (
    <Tabs tabs={[...tabs]} active={active} onChange={onChange} label={label}>
      <TabPanel id={active}>{children}</TabPanel>
    </Tabs>
  )
}

/** A titled part of a view, so related cards read as one group. */
export function Section({ title, description, children, className }: { title: string; description?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('flex flex-col gap-3', className)}>
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {description && <p className="text-xs text-slate-500">{description}</p>}
      </div>
      {children}
    </section>
  )
}
