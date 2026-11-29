import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { useBulkCategorise, useRuleHistory } from '@/lib/data'
import { autoCategorise, type RuleRow } from '@/lib/finance'

const plural = (n: number) => `${n} transaction${n === 1 ? '' : 's'}`

/**
 * Categorises what it can from saved rules and earlier choices. The button shows the proposal; nothing changes until
 * it is applied, and only uncategorised transactions are ever touched.
 */
export function AutoCategorise({ rules, categories }: { rules: RuleRow[]; categories: { id: string; name: string }[] }) {
  const history = useRuleHistory()
  const bulk = useBulkCategorise()
  const [open, setOpen] = useState(false)
  const [unticked, setUnticked] = useState<Set<string>>(new Set())
  const [done, setDone] = useState<string | null>(null)

  const { groups, left } = autoCategorise((history.data ?? []) as Parameters<typeof autoCategorise>[0], rules)
  const keyOf = (g: (typeof groups)[number]) => g.ids[0]!
  const chosen = groups.filter((g) => !unticked.has(keyOf(g)))
  const count = chosen.reduce((a, g) => a + g.ids.length, 0)
  const nameOf = (g: (typeof groups)[number]) => (g.is_transfer ? 'Transfer (excluded)' : (categories.find((c) => c.id === g.category_id)?.name ?? 'Removed category'))

  const apply = () =>
    bulk.mutate(
      chosen.map((g) => ({ ids: g.ids, category_id: g.category_id, is_transfer: g.is_transfer })),
      {
        onSuccess: () => {
          setDone(`${plural(count)} categorised.`)
          setOpen(false)
          setUnticked(new Set())
        },
      },
    )

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Fill in uncategorised transactions from your saved rules and how you categorised the same payee before.</p>
        <Button onClick={() => (setDone(null), setOpen(!open))} aria-expanded={open}>
          Auto-categorise
        </Button>
      </div>
      <ErrorNote error={history.error ?? bulk.error} />
      {done && (
        <p role="status" className="mt-2 text-sm text-green-800">
          {done}
        </p>
      )}
      {open && history.isLoading && <p className="mt-2 text-sm">Loading…</p>}
      {open && !history.isLoading && groups.length === 0 && (
        <p role="status" className="mt-2 text-sm text-slate-600">
          {left === 0 ? 'Everything is already categorised.' : `Nothing to go on yet for the ${plural(left)} left. Categorise one from a payee and press the button again.`}
        </p>
      )}
      {open && groups.length > 0 && (
        <div className="mt-3">
          <ul aria-label="Proposed categories" className="max-h-96 overflow-y-auto text-sm">
            {groups.map((g) => (
              <li key={keyOf(g)} className="border-t border-slate-100 py-2">
                <label className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={!unticked.has(keyOf(g))}
                    onChange={(e) => {
                      const next = new Set(unticked)
                      if (e.target.checked) next.delete(keyOf(g))
                      else next.add(keyOf(g))
                      setUnticked(next)
                    }}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="font-medium">{g.payee}</span> → <span className="font-medium">{nameOf(g)}</span>
                    <span className="block truncate text-xs text-slate-500">{g.example}</span>
                    <span className="block text-xs text-slate-500">
                      {plural(g.ids.length)} · {g.reason}
                    </span>
                  </span>
                  <span className="whitespace-nowrap tabular-nums">
                    <Money value={g.total} />
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button disabled={count === 0 || bulk.isPending} onClick={apply}>
              {bulk.isPending ? 'Working…' : `Apply to ${plural(count)}`}
            </Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            {left > 0 && <span className="text-sm text-slate-500">{plural(left)} will stay uncategorised.</span>}
          </div>
        </div>
      )}
    </Card>
  )
}
