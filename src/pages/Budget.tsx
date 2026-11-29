import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Select } from '@/components/ui/field'
import { today, useBudgetPlans, useBudgetTransactions, useCategories, useDeleteOverride, useOverrides } from '@/lib/data'
import { budgetMonths, budgetRows, budgetYearOf, completedMonths, monthlyActuals, savingsRate } from '@/lib/finance'
import { money } from '@/lib/money'
import { Money, Percent } from '@/components/ui/money'

const lastDayOf = (month: string) => format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0), 'yyyy-MM-dd')
const monthLabel = (m: string) => format(parseISO(`${m}-01`), 'MMM')

export function Budget() {
  const [year, setYear] = useState(budgetYearOf(today()))
  const months = budgetMonths(year)
  const from = `${months[0]}-01`
  const to = lastDayOf(months[11]!)

  const categories = useCategories()
  const plans = useBudgetPlans(year)
  const txns = useBudgetTransactions(from, to)
  const overrides = useOverrides(from, to)
  const delOverride = useDeleteOverride()

  const error = categories.error ?? plans.error ?? txns.error ?? overrides.error
  if (categories.isLoading || plans.isLoading || txns.isLoading || overrides.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const cats = categories.data ?? []
  const done = completedMonths(year, today())
  const actuals = monthlyActuals(
    txns.data ?? [],
    cats,
    (overrides.data ?? []).map((o) => ({ month: o.month, category_id: o.category_id, amount: o.amount })),
  )
  const overridden = new Set((overrides.data ?? []).map((o) => `${o.category_id}|${o.month.slice(0, 7)}`))
  const rows = new Map(budgetRows((plans.data ?? []).map((p) => ({ category_id: p.category_id, plan_annual: p.plan_annual })), actuals, done).map((r) => [r.category_id, r]))
  const isBonus = (name: string) => name.startsWith('Bonus')

  const sections = [
    { title: 'Income', cats: cats.filter((c) => c.kind === 'income') },
    { title: 'Required spending', cats: cats.filter((c) => c.kind === 'expense' && c.group === 'required') },
    { title: 'Discretionary spending', cats: cats.filter((c) => c.kind === 'expense' && c.group === 'discretionary') },
  ]
  const ytd = (kind: 'income' | 'expense') =>
    cats.filter((c) => c.kind === kind).reduce((a, c) => a.plus(rows.get(c.id)?.ytdActual ?? 0), money(0))
  const income = ytd('income')
  const expenses = ytd('expense')
  const hasPlan = (plans.data ?? []).length > 0

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Budget</h1>
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium text-slate-700">Budget year</span>
          <Select className="w-44" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[year - 1, year, year + 1].map((y) => (
              <option key={y} value={y}>
                May {y} – Apr {y + 1}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {!hasPlan && <Card className="text-sm text-slate-600">No budget plan for this year yet. Import the workbook (README) or add plan lines.</Card>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Income, year to date', <Money key="i" value={income} />],
          ['Spending, year to date', <Money key="s" value={expenses} />],
          ['Net savings, year to date', <Money key="n" value={income.minus(expenses)} />],
          ['Savings rate', done.length === 0 ? '—' : <Percent key="r" value={savingsRate(income, expenses)} />],
        ].map(([label, value]) => (
          <Card key={String(label)} className="p-4">
            <p className="text-sm text-slate-600">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>
      <p className="text-xs text-slate-500">
        Year to date runs to the end of the last completed month ({done.length === 0 ? 'none yet' : `${monthLabel(done[0]!)} – ${monthLabel(done[done.length - 1]!)}`}). Actuals come from
        categorised bank transactions, or a manual override for a month. Transfers and uncategorised transactions do not count; <a className="underline" href="/transactions">categorise them</a>.
      </p>

      {sections.map((s) => (
        <Card key={s.title} className="overflow-x-auto">
          <h2 className="mb-2 font-semibold">{s.title}</h2>
          <table className="w-full min-w-[64rem] text-sm">
            <thead>
              <tr className="text-left text-slate-600">
                <th className="py-1 pr-2">Category</th>
                <th className="py-1 pr-2 text-right">Plan / month</th>
                {months.map((m) => (
                  <th key={m} className="py-1 px-1 text-right">
                    {monthLabel(m)}
                  </th>
                ))}
                <th className="py-1 pl-2 text-right">YTD plan</th>
                <th className="py-1 pl-2 text-right">YTD actual</th>
                <th className="py-1 pl-2 text-right" title="Actual minus plan: in brackets means below plan">Variance</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {s.cats.map((c) => {
                const r = rows.get(c.id)
                const noSpread = isBonus(c.name) // a bonus is paid in one month, so a monthly plan is meaningless
                const variance = r && !noSpread ? r.ytdVariance : null
                return (
                  <tr key={c.id} className="border-t border-slate-100">
                    <td className="py-1 pr-2">{c.name}</td>
                    <td className="py-1 pr-2 text-right">{r && !noSpread ? <Money value={r.planMonthly} /> : '—'}</td>
                    {months.map((m) => {
                      const v = actuals.get(c.id)?.get(m)
                      return (
                        <td key={m} className={`py-1 px-1 text-right ${done.includes(m) ? '' : 'text-slate-400'}`}>
                          {v && !v.isZero() ? (
                            <span title={overridden.has(`${c.id}|${m}`) ? 'Manual override' : undefined}>
                              <Money value={v} compact />
                              {overridden.has(`${c.id}|${m}`) ? '*' : ''}
                            </span>
                          ) : (
                            ''
                          )}
                        </td>
                      )
                    })}
                    <td className="py-1 pl-2 text-right">{r && !noSpread ? <Money value={r.ytdPlan} /> : '—'}</td>
                    <td className="py-1 pl-2 text-right">{r ? <Money value={r.ytdActual} /> : '—'}</td>
                    <td className="py-1 pl-2 text-right">{variance ? <Money value={variance} /> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      ))}

      {(overrides.data ?? []).length > 0 && (
        <Card>
          <details>
            <summary className="cursor-pointer font-semibold">Manual overrides ({overrides.data!.length})</summary>
            <p className="my-2 text-sm text-slate-600">
              An override replaces the bank-transaction total for that category and month (the workbook import creates them for months before the bank feed). Delete one to
              use the transactions instead.
            </p>
            <ErrorNote error={delOverride.error} />
            <table className="text-sm">
              <tbody className="tabular-nums">
                {overrides.data!.map((o) => (
                  <tr key={o.id} className="border-t border-slate-100">
                    <td className="py-1 pr-3">{o.month.slice(0, 7)}</td>
                    <td className="py-1 pr-3">{cats.find((c) => c.id === o.category_id)?.name}</td>
                    <td className="py-1 pr-3 text-right"><Money value={o.amount} /></td>
                    <td>
                      <Button size="sm" variant="ghost" onClick={() => delOverride.mutate(o.id)}>
                        Delete
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </Card>
      )}
    </div>
  )
}
