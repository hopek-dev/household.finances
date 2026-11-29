import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Select } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { useAddRules, useApplyRules, useRuleHistory } from '@/lib/data'
import { matchTypeFor, standardRuleRows, suggestRules, type RuleRow } from '@/lib/finance'

/**
 * Proposes a rule for each payee that is not yet categorised. Nothing changes until the person presses the button;
 * the ticked rules are then saved and applied to the uncategorised transactions.
 */
export function RuleSuggestions({ rules, categories }: { rules: RuleRow[]; categories: { id: string; name: string; kind: 'income' | 'expense'; group?: string | null }[] }) {
  const history = useRuleHistory()
  const add = useAddRules()
  const apply = useApplyRules()
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const [unticked, setUnticked] = useState<Set<string>>(new Set())
  const [done, setDone] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  const suggestions = suggestRules(history.data ?? [], categories, rules)
  const target = (match: string, proposed: string) => chosen[match] ?? proposed
  const ready = suggestions.filter((s) => target(s.match, s.target) !== '' && !unticked.has(s.match))
  const standard = standardRuleRows(categories, rules)
  const busy = add.isPending || apply.isPending
  const shown = showAll ? suggestions : suggestions.slice(0, 40)

  const saveAndApply = async (rows: Parameters<typeof add.mutateAsync>[0], label: string) => {
    setDone(null)
    const saved = await add.mutateAsync(rows)
    const count = await apply.mutateAsync([...rules.filter((r) => !r.is_suggestion), ...saved])
    setChosen({})
    setUnticked(new Set())
    setDone(`${rows.length} ${label} saved; ${count} transaction${count === 1 ? '' : 's'} categorised.`)
  }

  return (
    <Card>
      <details open={suggestions.length > 0}>
        <summary className="cursor-pointer font-semibold">Suggested rules ({suggestions.length} payees not categorised)</summary>
        <p className="my-2 text-sm text-slate-600">
          Check each category, change any that are wrong and choose one where it is blank. Ticked rows become rules that also apply to future transactions.
        </p>
        <ErrorNote error={history.error ?? add.error ?? apply.error} />
        {done && (
          <p role="status" className="mb-2 text-sm text-green-800">
            {done}
          </p>
        )}
        {suggestions.length === 0 ? (
          <p className="text-sm text-slate-500">{history.isLoading ? 'Loading…' : 'Every transaction is categorised or covered by a rule.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs" aria-label="Suggested rules">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="py-1"></th>
                  <th className="py-1">Payee in the description</th>
                  <th className="py-1 text-right">Transactions</th>
                  <th className="py-1 text-right">Total</th>
                  <th className="py-1 pl-3">Budget category</th>
                  <th className="py-1">Why</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const value = target(s.match, s.target)
                  return (
                    <tr key={s.match} className="border-t border-slate-100">
                      <td className="py-1 pr-2">
                        <input
                          type="checkbox"
                          aria-label={`Create a rule for ${s.match}`}
                          checked={value !== '' && !unticked.has(s.match)}
                          disabled={value === ''}
                          onChange={(e) => {
                            const next = new Set(unticked)
                            if (e.target.checked) next.delete(s.match)
                            else next.add(s.match)
                            setUnticked(next)
                          }}
                        />
                      </td>
                      <td className="py-1" title={s.example}>
                        {s.match}
                      </td>
                      <td className="py-1 text-right tabular-nums">{s.count}</td>
                      <td className="py-1 text-right tabular-nums">
                        <Money value={s.total} />
                      </td>
                      <td className="py-1 pl-3">
                        <Select aria-label={`Category for ${s.match}`} className="w-52 text-xs" value={value} onChange={(e) => setChosen({ ...chosen, [s.match]: e.target.value })}>
                          <option value="">Choose…</option>
                          <option value="transfer">Transfer (excluded)</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="py-1 text-slate-500">{chosen[s.match] !== undefined ? 'your choice' : s.reason}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {suggestions.length > 40 && (
          <Button className="mt-2" size="sm" variant="ghost" onClick={() => setShowAll(!showAll)}>
            {showAll ? 'Show the first 40' : `Show all ${suggestions.length}`}
          </Button>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            disabled={busy || ready.length === 0}
            onClick={() =>
              saveAndApply(
                ready.map((s) => {
                  const value = target(s.match, s.target)
                  return {
                    match_field: 'description' as const,
                    match_type: matchTypeFor(s.match),
                    match_value: s.match,
                    category_id: value === 'transfer' ? null : value,
                    is_transfer: value === 'transfer',
                    priority: 100,
                    is_suggestion: false,
                  }
                }),
                'rules',
              ).catch(() => {})
            }
          >
            {busy ? 'Working…' : `Create ${ready.length} rule${ready.length === 1 ? '' : 's'} and categorise`}
          </Button>
          {standard.length > 0 && (
            <Button variant="outline" disabled={busy} onClick={() => saveAndApply(standard, 'standard rules').catch(() => {})}>
              Add {standard.length} standard UK payee rules
            </Button>
          )}
        </div>
      </details>
    </Card>
  )
}
