import { Fragment, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Select } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { useAccounts, useAddRules, useApplyRules, useRuleHistory } from '@/lib/data'
import { matchTypeFor, standardRuleRows, suggestRules, type HistoryTxn, type RuleRow } from '@/lib/finance'

const unique = (values: (string | null | undefined)[]) => [...new Set(values.filter((v): v is string => Boolean(v)))]
const some = (values: string[], limit: number) => (values.length > limit ? `${values.slice(0, limit).join('; ')} (+${values.length - limit} more)` : values.join('; '))

/** What is known about a payee's transactions, in a line or two, to recognise it by. */
function Details({ txns, accountName }: { txns: HistoryTxn[]; accountName: (id?: string) => string }) {
  const descriptions = unique(txns.map((t) => t.description?.replace(/\s+/g, ' ')))
  const dates = txns.map((t) => t.date ?? '').filter(Boolean)
  const facts = [
    dates.length === 0 ? '' : dates.length === 1 || dates[0] === dates[dates.length - 1] ? dates[0]! : `${dates[dates.length - 1]} to ${dates[0]}`,
    some(unique(txns.map((t) => accountName(t.account_id))), 3),
    unique(txns.map((t) => t.monzo_category?.replaceAll('_', ' '))).length > 0 ? `Monzo: ${some(unique(txns.map((t) => t.monzo_category?.replaceAll('_', ' '))), 3)}` : '',
  ].filter(Boolean)
  const notes = unique(txns.map((t) => t.monzo_notes))
  return (
    <span className="block text-[11px] text-slate-500">
      <span className="block text-slate-700">{some(descriptions, 2)}</span>
      <span className="block">{facts.join(' · ')}</span>
      {notes.length > 0 && <span className="block italic">Note: {some(notes, 2)}</span>}
    </span>
  )
}

/**
 * Proposes a rule for each payee that is not yet categorised. Nothing changes until the person presses the button;
 * the ticked rules are then saved and applied to the uncategorised transactions.
 */
export function RuleSuggestions({ rules, categories }: { rules: RuleRow[]; categories: { id: string; name: string; kind: 'income' | 'expense'; group?: string | null }[] }) {
  const history = useRuleHistory()
  const accounts = useAccounts()
  const accountName = (id?: string) => accounts.data?.find((a) => a.id === id)?.name ?? ''
  const [openPayee, setOpenPayee] = useState<string | null>(null)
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
                  <th className="py-1">Payee, with what the bank says</th>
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
                    <Fragment key={s.match}>
                    <tr className="border-t border-slate-100 align-top">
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
                      <td className="py-1 pr-2">
                        <span className="font-medium">{s.match}</span>
                        <Details txns={s.txns} accountName={accountName} />
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        <button type="button" className="underline" aria-expanded={openPayee === s.match} aria-label={`Show the transactions for ${s.match}`} onClick={() => setOpenPayee(openPayee === s.match ? null : s.match)}>
                          {s.count} {openPayee === s.match ? '▴' : '▾'}
                        </button>
                      </td>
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
                    {openPayee === s.match && (
                      <tr>
                        <td />
                        <td colSpan={5} className="pb-2">
                          <table className="w-full rounded-md bg-slate-50 text-[11px]" aria-label={`Transactions for ${s.match}`}>
                            <tbody>
                              {s.txns.slice(0, 50).map((t, n) => (
                                <tr key={n} className="border-t border-slate-200 align-top">
                                  <td className="whitespace-nowrap px-2 py-1">{t.date}</td>
                                  <td className="px-2 py-1">
                                    {t.merchant_name && <span className="font-medium">{t.merchant_name} · </span>}
                                    {t.description}
                                    {t.monzo_notes && <span className="block italic">Note: {t.monzo_notes}</span>}
                                  </td>
                                  <td className="px-2 py-1">{accountName(t.account_id)}</td>
                                  <td className="px-2 py-1">{t.monzo_category?.replaceAll('_', ' ')}</td>
                                  <td className="px-2 py-1 text-right tabular-nums">
                                    <Money value={t.amount} />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {s.txns.length > 50 && <p className="text-[11px] text-slate-500">Showing the latest 50 of {s.txns.length}.</p>}
                        </td>
                      </tr>
                    )}
                    </Fragment>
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
