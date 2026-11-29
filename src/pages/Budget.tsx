import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { BudgetCell } from '@/components/BudgetCell'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import {
  today,
  useAssumptionRows,
  useBudgetPlans,
  useBudgetTransactions,
  useCategories,
  useDeleteOverride,
  useIncomeSources,
  useOverrides,
  useRates,
  useSetAssumption,
  useSetOverride,
} from '@/lib/data'
import {
  budgetMonths,
  budgetYearOf,
  categoryOutlook,
  completedMonths,
  currentAssumptions,
  monthlyActuals,
  parseForecastOverrides,
  parseForecastSettings,
  savingsRate,
  type ForecastBasis,
  type ForecastSettings,
  type OutlookCell,
} from '@/lib/finance'
import { money } from '@/lib/money'
import { Money, Percent } from '@/components/ui/money'

const lastDayOf = (month: string) => format(new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0), 'yyyy-MM-dd')
const monthLabel = (m: string) => format(parseISO(`${m}-01`), 'MMM')
const sum = (values: (Parameters<typeof money>[0] | undefined)[]) => values.reduce<ReturnType<typeof money>>((a, v) => a.plus(v ?? 0), money(0))

export function Budget() {
  const [year, setYear] = useState(budgetYearOf(today()))
  const months = budgetMonths(year)
  const from = `${months[0]}-01`
  const to = lastDayOf(months[11]!)

  const categories = useCategories()
  const plans = useBudgetPlans(year)
  const txns = useBudgetTransactions(from, to)
  const overrides = useOverrides(from, to)
  const assumptionRows = useAssumptionRows()
  const income = useIncomeSources()
  const { rates, isLoading: ratesLoading, error: ratesError } = useRates()
  const setOverride = useSetOverride()
  const delOverride = useDeleteOverride()
  const setAssumption = useSetAssumption()

  const queries = [categories, plans, txns, overrides, assumptionRows, income]
  const error = queries.find((q) => q.error)?.error ?? ratesError
  if (ratesLoading || queries.some((q) => q.isLoading)) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const cats = categories.data ?? []
  const done = completedMonths(year, today())
  const thisMonth = today().slice(0, 7)
  // Card and Wise lines can be in other currencies: they count in pounds at today's rate.
  const unrated = new Set<string>()
  const inPounds = (txns.data ?? []).flatMap((t) => {
    const ccy = t.currency.trim()
    if (ccy === 'GBP') return [t]
    const rate = rates[ccy]
    if (!rate) {
      unrated.add(ccy)
      return []
    }
    return [{ ...t, amount: rate.rate.times(t.amount).toNumber() }]
  })
  const typedActuals = (overrides.data ?? []).map((o) => ({ month: o.month, category_id: o.category_id, amount: o.amount }))
  const actuals = monthlyActuals(inPounds, cats, typedActuals)
  const overrideId = new Map((overrides.data ?? []).map((o) => [`${o.category_id}|${o.month.slice(0, 7)}`, o.id]))
  const dataMonths = done.filter((m) => [...actuals.values()].some((per) => per.has(m)))

  const assumptions = currentAssumptions(assumptionRows.data ?? [], today())
  const settings = parseForecastSettings(assumptions.get('budget_forecast_settings'))
  const typedForecasts = parseForecastOverrides(assumptions.get('budget_forecast_overrides'))
  const saveSettings = (next: ForecastSettings) =>
    setAssumption.mutate({ key: 'budget_forecast_settings', value_type: 'text', value_text: JSON.stringify(next), notes: 'Budget forecast basis' })
  const saveForecast = (key: string, v: number | null) => {
    const next = { ...typedForecasts }
    if (v === null) delete next[key]
    else next[key] = v
    setAssumption.mutate({ key: 'budget_forecast_overrides', value_type: 'text', value_text: JSON.stringify(next), notes: 'Forecasts typed on the Budget page' })
  }

  const planOf = new Map((plans.data ?? []).map((p) => [p.category_id, p.plan_annual]))
  const isBonus = (name: string) => name.startsWith('Bonus')
  const bonusMonth = (name: string) =>
    isBonus(name) ? (income.data?.find((i) => i.type === 'bonus' && name.endsWith(i.person) && i.pay_month)?.pay_month ?? null) : null

  const rows = cats.map((c) => {
    const perMonth = actuals.get(c.id) ?? new Map()
    const planAnnual = money(planOf.get(c.id) ?? 0)
    const cells = categoryOutlook({
      kind: c.kind,
      planAnnual,
      months,
      completed: done,
      dataMonths,
      actuals: perMonth,
      settings,
      overrides: Object.fromEntries(months.flatMap((m) => (typedForecasts[`${c.id}|${m}`] === undefined ? [] : [[m, typedForecasts[`${c.id}|${m}`]!]]))),
      payMonth: bonusMonth(c.name),
    })
    const ytdActual = sum(done.map((m) => cells.get(m)?.value))
    const outlook = sum(months.map((m) => cells.get(m)?.value))
    // A bonus is paid in one month, so it has no meaningful "so far" budget.
    const ytdBudget = isBonus(c.name) ? null : planAnnual.times(done.length).div(12)
    return { c, perMonth, cells, planAnnual, ytdActual, ytdBudget, outlook }
  })

  const totals = (kind: 'income' | 'expense') => {
    const r = rows.filter((x) => x.c.kind === kind)
    return {
      actual: sum(r.map((x) => x.ytdActual)),
      toGo: sum(r.map((x) => x.outlook.minus(x.ytdActual))),
      outlook: sum(r.map((x) => x.outlook)),
      budget: sum(r.map((x) => x.planAnnual)),
    }
  }
  const inc = totals('income')
  const exp = totals('expense')
  const columns = [
    ['Actual to date', 'actual'],
    ['Forecast to go', 'toGo'],
    ['Full-year outlook', 'outlook'],
    ['Full-year budget', 'budget'],
  ] as const

  const sections = [
    { title: 'Income', rows: rows.filter((r) => r.c.kind === 'income') },
    { title: 'Required spending', rows: rows.filter((r) => r.c.kind === 'expense' && r.c.group === 'required') },
    { title: 'Discretionary spending', rows: rows.filter((r) => r.c.kind === 'expense' && r.c.group === 'discretionary') },
  ]
  const kindOfMonth = (m: string) => (done.includes(m) ? (dataMonths.includes(m) ? 'Actual' : 'No data') : 'Forecast')
  const monthShade = (m: string) => (done.includes(m) ? '' : 'bg-sky-50')

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Budget</h1>
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium text-slate-700">Budget year</span>
          <Select className="w-44" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[budgetYearOf(today()) - 1, budgetYearOf(today()), budgetYearOf(today()) + 1].map((y) => (
              <option key={y} value={y}>
                May {y} – Apr {y + 1}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {(plans.data ?? []).length === 0 && <Card className="text-sm text-slate-600">No budget plan for this year yet. Import the workbook (README) or add plan lines.</Card>}
      <ErrorNote error={setOverride.error ?? delOverride.error ?? setAssumption.error} />
      {unrated.size > 0 && <ErrorNote error={new Error(`Transactions in ${[...unrated].join(', ')} are left out: add an FX rate for them.`)} />}

      <Card className="overflow-x-auto">
        <h2 className="mb-2 font-semibold">Summary</h2>
        <table className="w-full min-w-[36rem] text-sm tabular-nums" aria-label="Budget summary">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="py-1"></th>
              {columns.map(([title]) => (
                <th key={title} className="py-1 text-right">
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ['Income', (k: (typeof columns)[number][1]) => <Money value={inc[k]} />],
              ['Spending', (k: (typeof columns)[number][1]) => <Money value={exp[k]} />],
              ['Net savings', (k: (typeof columns)[number][1]) => <Money value={inc[k].minus(exp[k])} />],
              ['Savings rate', (k: (typeof columns)[number][1]) => (inc[k].isZero() ? '—' : <Percent value={savingsRate(inc[k], exp[k])} />)],
            ].map(([label, cell]) => (
              <tr key={label as string} className="border-t border-slate-100">
                <td className="py-1">{label as string}</td>
                {columns.map(([title, k]) => (
                  <td key={title} className="py-1 text-right">
                    {(cell as (key: typeof k) => React.ReactNode)(k)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">
          Actuals cover finished months ({done.length === 0 ? 'none yet' : `${monthLabel(done[0]!)} – ${monthLabel(done[done.length - 1]!)}`}); each month moves from forecast to actual once it ends. The
          outlook is actuals plus the forecast.
        </p>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Forecast assumptions</h2>
        <div className="flex flex-wrap items-end gap-4 text-sm">
          <Field label="Months to come are based on">
            <Select aria-label="Forecast basis" className="w-64" value={settings.basis} onChange={(e) => saveSettings({ ...settings, basis: e.target.value as ForecastBasis })}>
              <option value="budget">The budget (a twelfth each month)</option>
              <option value="last3">Average of the last 3 months of actuals</option>
              <option value="last">The last month of actuals</option>
            </Select>
          </Field>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-slate-700">Income change</span>
            <EditableNumber label="Forecast income change" percent className="w-20" value={settings.incomePct} onSave={(v) => v > -1 && saveSettings({ ...settings, incomePct: v })} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-slate-700">Spending change</span>
            <EditableNumber label="Forecast spending change" percent className="w-20" value={settings.expensePct} onSave={(v) => v > -1 && saveSettings({ ...settings, expensePct: v })} />
          </label>
          {Object.keys(typedForecasts).length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setAssumption.mutate({ key: 'budget_forecast_overrides', value_type: 'text', value_text: '{}', notes: 'Forecasts typed on the Budget page' })}
            >
              Clear all typed forecasts
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs text-slate-500">Bonuses are forecast in the month they are paid. A forecast you type into a cell below wins over these.</p>
      </Card>

      <p className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <span className="rounded border border-slate-200 px-2 py-0.5">Actual: from transactions</span>
        <span className="rounded border border-slate-200 bg-sky-50 px-2 py-0.5 italic">Forecast</span>
        <span className="rounded bg-amber-100 px-2 py-0.5">Typed by hand</span>
        <span>
          Click any figure to change it. Transfers and uncategorised transactions do not count; <a className="underline" href="/transactions">categorise them</a>.
        </span>
      </p>

      {sections.map((s) => (
        <Card key={s.title} className="overflow-x-auto">
          <h2 className="mb-2 font-semibold">{s.title}</h2>
          <table className="w-full min-w-[78rem] text-sm">
            <thead>
              <tr className="text-left align-bottom text-slate-600">
                <th className="py-1 pr-2">Category</th>
                <th className="py-1 pr-2 text-right">Budget / month</th>
                {months.map((m) => (
                  <th key={m} className={`px-1 py-1 text-right ${monthShade(m)}`}>
                    {monthLabel(m)}
                    <span className="block text-[10px] font-normal uppercase">{kindOfMonth(m)}</span>
                  </th>
                ))}
                <th className="py-1 pl-2 text-right">Actual to date</th>
                <th className="py-1 pl-2 text-right" title="Actual to date minus the budget for the same months: in brackets means below budget">
                  vs budget to date
                </th>
                <th className="py-1 pl-2 text-right">Full-year outlook</th>
                <th className="py-1 pl-2 text-right">Full-year budget</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {s.rows.map(({ c, perMonth, cells, planAnnual, ytdActual, ytdBudget, outlook }) => (
                <tr key={c.id} className="border-t border-slate-100">
                  <td className="py-1 pr-2">{c.name}</td>
                  <td className="py-1 pr-2 text-right">{isBonus(c.name) ? '—' : <Money value={planAnnual.div(12)} />}</td>
                  {months.map((m) => {
                    const key = `${c.id}|${m}`
                    const cell = cells.get(m) as OutlookCell
                    const finished = done.includes(m)
                    const id = overrideId.get(key)
                    const soFar = m === thisMonth && perMonth.get(m) ? `So far this month: ${perMonth.get(m)!.toFixed(2)}` : undefined
                    return (
                      <td key={m} className={`px-0.5 py-0.5 text-right ${monthShade(m)}`}>
                        <BudgetCell
                          label={`${c.name} ${m} ${finished ? 'actual' : 'forecast'}`}
                          cell={cell}
                          empty={finished && !perMonth.has(m)}
                          manual={finished ? id !== undefined : cell.source === 'override'}
                          soFar={soFar}
                          onSave={(v) => (finished ? setOverride.mutate({ month: `${m}-01`, category_id: c.id, amount: v }) : saveForecast(key, v))}
                          onReset={() => (finished ? id && delOverride.mutate(id) : saveForecast(key, null))}
                        />
                      </td>
                    )
                  })}
                  <td className="py-1 pl-2 text-right">
                    <Money value={ytdActual} />
                  </td>
                  <td className="py-1 pl-2 text-right">{ytdBudget ? <Money value={ytdActual.minus(ytdBudget)} /> : '—'}</td>
                  <td className="py-1 pl-2 text-right font-medium">
                    <Money value={outlook} />
                  </td>
                  <td className="py-1 pl-2 text-right">
                    <Money value={planAnnual} />
                  </td>
                </tr>
              ))}
              <tr className="border-t border-slate-300 font-semibold">
                <td className="py-1 pr-2">Total</td>
                <td className="py-1 pr-2 text-right">
                  <Money value={sum(s.rows.filter((r) => !isBonus(r.c.name)).map((r) => r.planAnnual.div(12)))} />
                </td>
                {months.map((m) => (
                  <td key={m} className={`px-1 py-1 text-right ${monthShade(m)}`}>
                    <Money value={sum(s.rows.map((r) => r.cells.get(m)?.value)).toDecimalPlaces(0)} compact />
                  </td>
                ))}
                <td className="py-1 pl-2 text-right">
                  <Money value={sum(s.rows.map((r) => r.ytdActual))} />
                </td>
                <td className="py-1 pl-2 text-right">
                  <Money value={sum(s.rows.map((r) => (r.ytdBudget ? r.ytdActual.minus(r.ytdBudget) : 0)))} />
                </td>
                <td className="py-1 pl-2 text-right">
                  <Money value={sum(s.rows.map((r) => r.outlook))} />
                </td>
                <td className="py-1 pl-2 text-right">
                  <Money value={sum(s.rows.map((r) => r.planAnnual))} />
                </td>
              </tr>
            </tbody>
          </table>
        </Card>
      ))}

      {(overrides.data ?? []).length > 0 && (
        <Card>
          <details>
            <summary className="cursor-pointer font-semibold">Actuals typed by hand ({overrides.data!.length})</summary>
            <p className="my-2 text-sm text-slate-600">
              A typed actual replaces the bank-transaction total for that category and month (the workbook import creates them for months before the bank feed). Delete one to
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
