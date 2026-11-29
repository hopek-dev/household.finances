import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { ErrorNote } from '@/components/ui/field'
import { useApplyRules, useRules } from '@/lib/data'
import type { RuleRow } from '@/lib/finance'

/** What the budget is calculated from. */
const BUDGET_QUERIES = ['budget-transactions', 'overrides', 'budget-plans', 'categories', 'fx', 'income', 'assumption-rows']

export interface BudgetLoad {
  /** Transactions counted in the budget, left uncategorised, and the date of the latest one. */
  counted: number
  uncategorised: number
  latest: string
}

/** Categorises new transactions with the approved rules, reads everything again and says what reached the budget. */
export function RefreshBudget({ load }: { load: BudgetLoad }) {
  const qc = useQueryClient()
  const rules = useRules()
  const apply = useApplyRules()
  const [done, setDone] = useState<{ categorised: number; at: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)

  const refresh = async () => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      const approved = ((await rules.refetch()).data ?? []).filter((r) => !r.is_suggestion) as RuleRow[]
      const categorised = approved.length > 0 ? await apply.mutateAsync(approved) : 0
      await Promise.all(BUDGET_QUERIES.map((k) => qc.invalidateQueries({ queryKey: [k] }, { throwOnError: true })))
      setDone({ categorised, at: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <Button onClick={refresh} disabled={busy}>
        {busy ? 'Refreshing…' : 'Refresh from transactions'}
      </Button>
      {done && (
        <span role="status" className="text-slate-700">
          Refreshed at {done.at}: {done.categorised} newly categorised. {load.counted} transaction{load.counted === 1 ? '' : 's'} in this budget year counted
          {load.latest ? `, latest ${load.latest}` : ''}.{' '}
          {load.uncategorised > 0 && (
            <Link className="underline" to="/transactions">
              {load.uncategorised} still uncategorised
            </Link>
          )}
        </span>
      )}
      <ErrorNote error={error} />
    </div>
  )
}
