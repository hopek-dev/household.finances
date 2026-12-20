import { TaxRatesWarning } from '@/components/TaxRatesWarning'
import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { ArrowDownLeft, ArrowUpRight, Layers, PiggyBank, TrendingUp } from 'lucide-react'
import { Hero, Stat, StatStrip } from '@/components/ui/stat'
import { useEffect, useRef, useState } from 'react'
import { differenceInCalendarDays, format, parseISO } from 'date-fns'
import { BudgetCell, PlanCell } from '@/components/BudgetCell'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ChartCard, Columns, RankedBars } from '@/components/charts'
import { CategoryManager } from '@/components/CategoryManager'
import { MonthSettings } from '@/components/MonthSettings'
import { RefreshBudget } from '@/components/RefreshBudget'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import {
  today,
  useAssumptionRows,
  useBudgetLinks,
  useBudgetPlans,
  useBudgetTransactions,
  useFxRows,
  useLoanTransactions,
  useCategories,
  useDeleteOverride,
  useAccounts,
  useIncomeSources,
  usePensionPots,
  useOverrides,
  useRates,
  useSaveBudgetPlans,
  useSetAssumption,
  useSetOverride,
} from '@/lib/data'
import {
  budgetMonths,
  budgetYearOf,
  categoryOutlook,
  currentAssumptions,
  freezeLinked,
  parsePayChanges,
  pensionContributions,
  shareOf,
  effectiveBudget,
  HISTORY_START,
  isSetAside,
  isSpending,
  loanPaymentTxns,
  monthlyActuals,
  monthOfDate,
  parseMonthConfig,
  periodEnd,
  periodStart,
  periodStatus,
  parseForecastOverrides,
  parseForecastSettings,
  type ForecastBasis,
  type ForecastSettings,
  type OutlookCell,
} from '@/lib/finance'
import { money } from '@/lib/money'
import { Money, Percent, Whole } from '@/components/ui/money'

const shortDay = (d: string) => format(parseISO(d), 'd MMM')
const monthLabel = (m: string) => format(parseISO(`${m}-01`), 'MMM')
const sum = (values: (Parameters<typeof money>[0] | undefined)[]) => values.reduce<ReturnType<typeof money>>((a, v) => a.plus(v ?? 0), money(0))

const SHOW_FORECAST = 'budget.showForecast'
const readPreference = (key: string) => {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
const writePreference = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Private windows can refuse storage; the toggle still works for this visit.
  }
}

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'grid', label: 'Month by month' },
  { key: 'settings', label: 'Settings' },
] as const

export function Budget() {
  const [tab, setTab] = usePageTab(TABS)
  const assumptionRows = useAssumptionRows()
  const assumptions = currentAssumptions(assumptionRows.data ?? [], today())
  const monthConfig = parseMonthConfig(assumptions.get('month_start_rules'))
  const thisMonth = monthOfDate(today(), monthConfig)
  const thisYear = budgetYearOf(`${thisMonth}-01`)

  const [chosenYear, setYear] = useState<number | null>(null)
  // A viewing preference, so it stays in this browser.
  const [showForecast, setShowForecast] = useState(() => readPreference(SHOW_FORECAST) !== 'no')
  const year = chosenYear ?? thisYear
  const months = budgetMonths(year)
  // Transactions are fetched for the whole budget year as the household defines its months.
  const from = periodStart(months[0]!, monthConfig)
  const to = periodEnd(months[11]!, monthConfig)

  const categories = useCategories()
  const plans = useBudgetPlans(year)
  const txns = useBudgetTransactions(from, to)
  // Typed actuals are stored against the month's name (its first calendar day), not its dates.
  const overrides = useOverrides(`${months[0]}-01`, `${months[11]}-01`)
  const income = useIncomeSources()
  const pots = usePensionPots()
  const accountList = useAccounts()
  const ledger = useLoanTransactions()
  const fxRows = useFxRows()
  const { rates, isLoading: ratesLoading, error: ratesError } = useRates()
  const setOverride = useSetOverride()
  const delOverride = useDeleteOverride()
  const savePlans = useSaveBudgetPlans()
  const links = useBudgetLinks(year)
  const setAssumption = useSetAssumption()

  // Freezing saves the year's pay and loan lines as they are now, and the budget it was carrying forward as its own.
  const saveFrozen = (next: typeof links.allFrozen) => setAssumption.mutate({ key: 'budget_frozen', value_type: 'text', value_text: JSON.stringify(next), notes: 'Budget lines frozen per year' })
  const freezeYear = () => {
    saveFrozen({ ...links.allFrozen, [String(year)]: freezeLinked(links.live, today()) })
    const inherited = (plans.data ?? []).filter((p) => p.budget_year !== year)
    if (inherited.length > 0 && !(plans.data ?? []).some((p) => p.budget_year === year)) {
      savePlans.mutate(inherited.map((p) => ({ budget_year: year, category_id: p.category_id, plan_annual: p.plan_annual })))
    }
  }
  const unfreezeYear = () => {
    const rest = { ...links.allFrozen }
    delete rest[String(year)]
    saveFrozen(rest)
  }
  // A year that has ended is frozen the first time it is opened: its budget should never move again.
  const autoFrozen = useRef<number | null>(null)
  useEffect(() => {
    if (autoFrozen.current === year || year >= thisYear || links.isLoading || plans.isLoading || categories.isLoading || income.isLoading || links.frozen || links.live.size === 0) return
    autoFrozen.current = year
    freezeYear()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [year, thisYear, links.isLoading, plans.isLoading, categories.isLoading, income.isLoading, links.frozen, links.live.size])

  const queries = [categories, plans, txns, overrides, assumptionRows, income, pots, accountList, ledger, fxRows]
  const error = queries.find((q) => q.error)?.error ?? ratesError ?? links.error
  if (ratesLoading || links.isLoading || queries.some((q) => q.isLoading)) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const cats = categories.data ?? []
  const statusOf = new Map(months.map((m) => [m, periodStatus(m, monthConfig, today())]))
  const done = months.filter((m) => statusOf.get(m) === 'complete')
  const current = months.find((m) => statusOf.get(m) === 'current')
  const lastTxn = (txns.data ?? []).reduce((a, t) => (t.date > a ? t.date : a), '')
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
  const manualOn = links.manualOn
  // With hand-typed figures off, the transactions are the only source of actuals; what was typed is kept, not shown.
  const typed = manualOn ? (overrides.data ?? []) : []
  const typedActuals = typed.map((o) => ({ month: o.month, category_id: o.category_id, amount: o.amount }))
  // Student loan repayments come from the loan ledger (statements uploaded on Student Loans), not the bank feed.
  const loanCategory = cats.find((c) => c.name === 'Student Loan Repayment')?.id
  const usdRows = (fxRows.data ?? []).filter((r) => r.currency.trim() === 'USD').sort((a, b) => a.as_of.localeCompare(b.as_of))
  // The rate in force on the payment date, or the earliest one held for payments before it.
  const usdOn = (date: string) => ([...usdRows].reverse().find((r) => r.as_of <= date) ?? usdRows[0])?.rate_to_gbp ?? 0
  const loanTxns = loanCategory && usdRows.length > 0 ? loanPaymentTxns(ledger.data ?? [], loanCategory, usdOn) : []
  const ledgerTo = (ledger.data ?? []).reduce((a, t) => (t.date > a ? t.date : a), '')
  const byMonth = <T extends { date: string }>(list: T[]) => list.map((t) => ({ ...t, date: `${monthOfDate(t.date, monthConfig)}-01` }))
  const bankTxns = loanTxns.length > 0 ? inPounds.filter((t) => t.category_id !== loanCategory) : inPounds
  const actuals = monthlyActuals(byMonth([...bankTxns, ...loanTxns]), cats, typedActuals)
  // Which months have records is judged on the bank feed (and typed figures): loan history alone does not make a month complete.
  const recorded = monthlyActuals(byMonth(bankTxns), cats, typedActuals)
  const overrideId = new Map(typed.map((o) => [`${o.category_id}|${o.month.slice(0, 7)}`, o.id]))
  const dataMonths = done.filter((m) => [...recorded.values()].some((per) => per.has(m)))

  const settings = parseForecastSettings(assumptions.get('budget_forecast_settings'))
  const typedForecasts = manualOn ? parseForecastOverrides(assumptions.get('budget_forecast_overrides')) : {}
  const saveSettings = (next: ForecastSettings) =>
    setAssumption.mutate({ key: 'budget_forecast_settings', value_type: 'text', value_text: JSON.stringify(next), notes: 'Budget forecast basis' })
  const saveForecast = (key: string, v: number | null) => {
    const next = { ...typedForecasts }
    if (v === null) delete next[key]
    else next[key] = v
    setAssumption.mutate({ key: 'budget_forecast_overrides', value_type: 'text', value_text: JSON.stringify(next), notes: 'Forecasts typed on the Budget page' })
  }

  const planOf = new Map((plans.data ?? []).map((p) => [p.category_id, p.plan_annual]))
  // Pay and loan repayments are worked out from their own pages unless typed over here.
  const lines = effectiveBudget(year, plans.data ?? [], links.linked, links.overrides)
  const setOverrideFlag = (category_id: string, on: boolean) => {
    const next = new Set(links.overrides)
    if (on) next.add(`${year}|${category_id}`)
    else next.delete(`${year}|${category_id}`)
    setAssumption.mutate({ key: 'budget_overrides', value_type: 'text', value_text: JSON.stringify([...next]), notes: 'Linked budget lines typed over by hand' })
  }
  const carried = (plans.data ?? []).some((p) => p.budget_year !== year)
  const savePlan = (category_id: string, plan_annual: number) => {
    // Editing a carried-forward budget copies the whole of it into this year first.
    const toSave = new Map(carried ? planOf : [])
    toSave.set(category_id, Number(plan_annual.toFixed(4)))
    savePlans.mutate([...toSave].map(([id, amount]) => ({ budget_year: year, category_id: id, plan_annual: amount })), {
      onSuccess: () => links.linked.has(category_id) && setOverrideFlag(category_id, true),
    })
  }
  const isBonus = (name: string) => name.startsWith('Bonus')
  const bonusMonth = (name: string) =>
    isBonus(name) ? (income.data?.find((i) => i.type === 'bonus' && name.endsWith(i.person) && i.pay_month)?.pay_month ?? null) : null

  const rows = cats.map((c) => {
    const perMonth = actuals.get(c.id) ?? new Map()
    const line = lines.get(c.id)
    const planAnnual = money(line?.plan_annual ?? 0)
    const schedule = line?.monthly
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
      ...(schedule ? { schedule } : {}),
    })
    const ytdActual = sum(done.map((m) => cells.get(m)?.value))
    const soFar = money(current ? (perMonth.get(current) ?? 0) : 0)
    const outlook = sum(months.map((m) => cells.get(m)?.value))
    // A bonus is paid in one month, so it has no meaningful "so far" budget.
    // Months with nothing recorded are left out, so a gap in the records does not read as an underspend.
    // The loan line has its own records, so it is compared over the months its ledger covers too.
    const covered = c.id === loanCategory ? done.filter((m) => dataMonths.includes(m) || perMonth.has(m)) : dataMonths
    const ytdBudget = schedule ? sum(covered.map((m) => schedule.get(m))) : isBonus(c.name) ? null : planAnnual.times(dataMonths.length).div(12)
    const manualPlan = !schedule
    const reset = line?.linked && manualPlan ? () => setOverrideFlag(c.id, false) : undefined
    return { c, perMonth, cells, planAnnual, ytdActual, soFar, ytdBudget, outlook, manualPlan, reset }
  })

  const totals = (kind: 'income' | 'expense') => {
    const r = rows.filter((x) => (kind === 'income' ? x.c.kind === 'income' : isSpending(x.c)))
    return {
      actual: sum(r.map((x) => x.ytdActual)),
      soFar: sum(r.map((x) => x.soFar)),
      toGo: sum(r.map((x) => x.outlook.minus(x.ytdActual).minus(x.soFar))),
      outlook: sum(r.map((x) => x.outlook)),
      budget: sum(r.map((x) => x.planAnnual)),
    }
  }
  const inc = totals('income')
  const exp = totals('expense')
  const aside = (...groups: ('savings' | 'investments' | 'capital')[]) => {
    const r = rows.filter((x) => groups.includes(x.c.group as 'savings'))
    return {
      actual: sum(r.map((x) => x.ytdActual)),
      soFar: sum(r.map((x) => x.soFar)),
      toGo: sum(r.map((x) => x.outlook.minus(x.ytdActual).minus(x.soFar))),
      outlook: sum(r.map((x) => x.outlook)),
      budget: sum(r.map((x) => x.planAnnual)),
    }
  }
  const invested = aside('investments')
  const capital = aside('capital')

  // The rates share one period: the full year when forecasts are shown, otherwise the finished months with figures.
  const periodMonths = showForecast ? months : dataMonths
  const livePots = (pots.data ?? []).filter((p) => accountList.data?.find((a) => a.id === p.account_id)?.is_active !== false)
  const payChanges = parsePayChanges(assumptions.get('pay_changes'))
  const pensions = pensionContributions(livePots, income.data ?? [], payChanges, periodMonths)
  const periodIncome = showForecast ? inc.outlook : inc.actual
  const periodSpending = showForecast ? exp.outlook : exp.actual
  const periodInvested = showForecast ? invested.outlook : invested.actual
  const periodCapital = showForecast ? capital.outlook : capital.actual
  // Savings: whatever is left of income after spending, investments and capital purchases, at any point in time. Money moved
  // into a savings account is part of it, not subtracted from it.
  const periodSavings = periodIncome.minus(periodSpending).minus(periodInvested).minus(periodCapital)
  // Pensions are paid on top of take-home pay, so the "effective" rates count them as pay as well as saving.
  const withPensions = periodIncome.plus(pensions)
  const rates4 = {
    saving: shareOf(periodSavings, periodIncome),
    investing: shareOf(periodInvested, periodIncome),
    both: shareOf(periodSavings.plus(periodInvested), periodIncome),
    effectiveInvesting: shareOf(periodInvested.plus(pensions), withPensions),
    effectiveBoth: shareOf(periodSavings.plus(periodInvested).plus(pensions), withPensions),
  }
  const columns = [
    ['Complete months', 'actual'],
    ['This month so far (incomplete)', 'soFar'],
    ['Still to come (forecast)', 'toGo'],
    ['Full-year outlook', 'outlook'],
    ['Full-year budget', 'budget'],
  ] as const
  const shownColumns = columns.filter(([, k]) => showForecast || (k !== 'toGo' && k !== 'outlook'))
  const shownMonths = months.filter((m) => showForecast || statusOf.get(m) !== 'future')

  const incomeRows = rows.filter((r) => r.c.kind === 'income')
  const expenseRows = rows.filter((r) => isSpending(r.c))
  const monthly = (r: (typeof rows)[number]) => (isBonus(r.c.name) ? 0 : r.planAnnual.div(12))
  const sections = [
    { title: 'Income', rows: rows.filter((r) => r.c.kind === 'income') },
    { title: 'Required spending', rows: rows.filter((r) => r.c.kind === 'expense' && r.c.group === 'required') },
    { title: 'Discretionary spending', rows: rows.filter((r) => r.c.kind === 'expense' && (r.c.group === 'discretionary' || r.c.group === null)) },
    ...[
      { title: 'Cash savings (paid in less taken out; part of savings)', rows: rows.filter((r) => r.c.group === 'savings') },
      { title: 'Investments (paid in less taken out)', rows: rows.filter((r) => r.c.group === 'investments') },
      { title: 'Capital purchases', rows: rows.filter((r) => r.c.group === 'capital') },
    ].filter((x) => x.rows.length > 0),
  ]
  const kindOfMonth = (m: string) => {
    if (statusOf.get(m) === 'current') return 'So far'
    if (statusOf.get(m) === 'future') return 'Forecast'
    // A finished month whose transactions stop part-way through is not yet a full actual.
    if (lastTxn !== '' && lastTxn >= periodStart(m, monthConfig) && lastTxn < periodEnd(m, monthConfig)) return `Only to ${shortDay(lastTxn)}`
    return dataMonths.includes(m) ? 'Actual' : 'No data'
  }
  const monthShade = (m: string) => (statusOf.get(m) === 'complete' ? '' : statusOf.get(m) === 'current' ? 'bg-amber-50' : 'bg-sky-50')

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Budget"
        description="What came in, what went out and what is left, by your own month."
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={showForecast}
                onChange={(e) => {
                  setShowForecast(e.target.checked)
                  writePreference(SHOW_FORECAST, e.target.checked ? 'yes' : 'no')
                }}
              />
              Show forecasts
            </label>
            <label className="flex items-center gap-2 text-sm">
              <span className="font-medium text-slate-700">Budget year</span>
              <Select className="w-72" value={year} onChange={(e) => setYear(Number(e.target.value))}>
                {Array.from({ length: thisYear + 2 - Number(HISTORY_START.slice(0, 4)) }, (_, i) => Number(HISTORY_START.slice(0, 4)) + i).map((y) => (
                  <option key={y} value={y}>
                    {y} ({format(parseISO(periodStart(`${y}-01`, monthConfig)), 'd MMM yy')} – {format(parseISO(periodEnd(`${y}-12`, monthConfig)), 'd MMM yy')})
                  </option>
                ))}
              </Select>
            </label>
          </>
        }
      />

      <TaxRatesWarning year={year} />
      <Card className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm" aria-label="Frozen budget">
        <p className="text-slate-600">
          {links.frozen ? (
            <>
              <strong className="text-slate-900">{year} is frozen</strong> since {format(parseISO(links.frozen.at), 'd MMM yyyy')}: its pay, bonus and loan repayment lines no longer change when settings do. Type over any line to change it.
            </>
          ) : (
            <>
              <strong className="text-slate-900">{year} follows your settings:</strong> its pay, bonus and loan repayment lines move when pay changes or loan settings do. Freeze it to keep them as they are.
            </>
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {links.frozen ? (
            <>
              <Button size="sm" variant="outline" disabled={setAssumption.isPending} onClick={freezeYear}>
                Update from settings
              </Button>
              <Button size="sm" variant="ghost" disabled={setAssumption.isPending} onClick={unfreezeYear}>
                Follow settings again
              </Button>
            </>
          ) : (
            <Button size="sm" disabled={setAssumption.isPending || links.live.size === 0} onClick={freezeYear}>
              Freeze {year}
            </Button>
          )}
        </div>
      </Card>

      {(plans.data ?? []).length === 0 && <Card className="text-sm text-slate-600">No budget plan for this year yet. Import the workbook (README) or add plan lines.</Card>}
      <RefreshBudget
        load={{
          counted: inPounds.filter((t) => t.category_id && !t.is_transfer).length,
          uncategorised: (txns.data ?? []).filter((t) => !t.category_id && !t.is_transfer).length,
          latest: lastTxn ? format(parseISO(lastTxn), 'd MMM yyyy') : '',
        }}
      />
      <ErrorNote error={setOverride.error ?? delOverride.error ?? setAssumption.error ?? savePlans.error} />
      {(plans.data?.[0]?.budget_year ?? year) !== year && (
        <p className="text-sm text-slate-600">
          No budget was set for {year}, so the {plans.data![0]!.budget_year} budget is carried forward.
        </p>
      )}
      {done.length > dataMonths.length && (
        <p className="text-sm text-amber-900">
          {done
            .filter((m) => !dataMonths.includes(m))
            .map((m) => monthLabel(m))
            .join(', ')}{' '}
          {done.length - dataMonths.length === 1 ? 'has' : 'have'} no actuals recorded, so the actual and outlook totals are missing {done.length - dataMonths.length === 1 ? 'it' : 'them'}. {manualOn ? 'Click a cell to type a figure, or upload the statements.' : 'Upload the statements for those months.'}
        </p>
      )}



      {current && (
        <Card className="border-amber-300 bg-amber-50 text-sm" aria-label="Month in progress">
          <strong>{format(parseISO(`${current}-01`), 'MMMM')} is not complete.</strong> It runs {shortDay(periodStart(current, monthConfig))} to {shortDay(periodEnd(current, monthConfig))} (day{' '}
          {differenceInCalendarDays(parseISO(today()), parseISO(periodStart(current, monthConfig))) + 1} of{' '}
          {differenceInCalendarDays(parseISO(periodEnd(current, monthConfig)), parseISO(periodStart(current, monthConfig))) + 1}). Its figures are partial until then:{' '}
          {lastTxn >= periodStart(current, monthConfig) ? `the latest transaction is ${shortDay(lastTxn)}.` : 'no transactions have arrived for it yet.'}
        </Card>
      )}
      {unrated.size > 0 && <ErrorNote error={new Error(`Transactions in ${[...unrated].join(', ')} are left out: add an FX rate for them.`)} />}






      <PageTabs tabs={TABS} active={tab} onChange={setTab} label="Budget views">
        {tab === 'overview' && (
          <>
          <Hero
            tone="amber"
            label="Disposable income"
            amount={showForecast ? inc.outlook.minus(exp.outlook) : inc.actual.minus(exp.actual)}
            sub={<>budget <Money value={inc.budget.minus(exp.budget)} /></>}
          />
          <StatStrip columns={3}>
            <Stat icon={ArrowDownLeft} tint="#4ade80" label={showForecast ? 'Income outlook' : 'Income so far'} value={<Money value={showForecast ? inc.outlook : inc.actual} />} sub={<>budget <Money value={inc.budget} /></>} />
            <Stat icon={ArrowUpRight} tint="#fb8686" label={showForecast ? 'Spending outlook' : 'Spending so far'} value={<Money value={showForecast ? exp.outlook : exp.actual} />} sub={<>budget <Money value={exp.budget} /></>} />
            <Stat icon={PiggyBank} tint="#7aa7ff" label="Savings rate" value={periodIncome.isZero() ? '—' : <Percent value={rates4.saving} />} sub={<>left after spending, investing and capital: <Money value={periodSavings} /></>} />
            <Stat icon={TrendingUp} tint="#4ade80" label="Investment rate" value={periodIncome.isZero() ? '—' : <Percent value={rates4.investing} />} sub={<>invested <Money value={periodInvested} /></>} />
            <Stat icon={Layers} tint="#7aa7ff" label="Savings and investment rate" value={periodIncome.isZero() ? '—' : <Percent value={rates4.both} />} sub={<>saved and invested <Money value={periodSavings.plus(periodInvested)} /></>} />
            <Stat icon={TrendingUp} tint="#fbbf24" label="Effective investment rate" value={periodIncome.isZero() ? '—' : <Percent value={rates4.effectiveInvesting} />} sub={<>invested and <Money value={pensions} /> into pensions</>} />
            <Stat icon={Layers} tint="#b49cff" label="Effective savings and investment rate" value={periodIncome.isZero() ? '—' : <Percent value={rates4.effectiveBoth} />} sub={<>saved, invested and <Money value={pensions} /> into pensions</>} />
          </StatStrip>
          <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
            <ChartCard title="Income and spending by month" subtitle={showForecast ? 'Finished months are actuals; later months are the forecast' : 'Actuals'}>
              <Columns
                data={shownMonths.map((m) => {
                  const total = (list: typeof rows) => sum(list.map((r) => (!showForecast && m === current ? r.soFar : r.cells.get(m)?.value))).toDecimalPlaces(0).toNumber()
                  const noData = done.includes(m) && !dataMonths.includes(m)
                  return {
                    month: monthLabel(m),
                    income: noData ? null : total(rows.filter((r) => r.c.kind === 'income')),
                    spending: noData ? null : total(rows.filter((r) => isSpending(r.c))),
                    aside: noData ? null : total(rows.filter((r) => isSetAside(r.c))),
                  }
                })}
                x="month"
                series={[
                  { key: 'income', name: 'Income' },
                  { key: 'spending', name: 'Spending' },
                  ...(rows.some((r) => isSetAside(r.c)) ? [{ key: 'aside', name: 'Saved and capital' }] : []),
                ]}
                label="Column chart of income and spending for each month of the budget year"
              />
            </ChartCard>
            <ChartCard title="Where the money goes" subtitle={showForecast ? 'Spending by category, full-year outlook' : 'Spending by category, finished months'}>
              <RankedBars
                data={rows.filter((r) => isSpending(r.c)).map((r) => ({ name: r.c.name, value: (showForecast ? r.outlook : r.ytdActual).toDecimalPlaces(0).toNumber() }))}
                label="Spending by category"
                valueLabel="Spending"
                limit={12}
              />
            </ChartCard>
          </div>
          <Card className="overflow-x-auto">
            <h2 className="mb-2 font-semibold">Summary</h2>
            <table className="w-full min-w-[36rem] text-sm tabular-nums" aria-label="Budget summary">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="py-1"></th>
                  {shownColumns.map(([title]) => (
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
                  ['Disposable income', (k: (typeof columns)[number][1]) => <Money value={inc[k].minus(exp[k])} />],
                  ['Invested', (k: (typeof columns)[number][1]) => <Money value={invested[k]} />],
                  ['Capital purchases', (k: (typeof columns)[number][1]) => <Money value={capital[k]} />],
                  ['Savings (left over)', (k: (typeof columns)[number][1]) => <Money value={inc[k].minus(exp[k]).minus(invested[k]).minus(capital[k])} />],
                  ['Savings rate', (k: (typeof columns)[number][1]) => (inc[k].isZero() ? '—' : <Percent value={shareOf(inc[k].minus(exp[k]).minus(invested[k]).minus(capital[k]), inc[k])} />)],
                ].map(([label, cell]) => (
                  <tr key={label as string} className="border-t border-slate-100">
                    <td className="py-1">{label as string}</td>
                    {shownColumns.map(([title, k]) => (
                      <td key={title} className="py-1 text-right">
                        {(cell as (key: typeof k) => React.ReactNode)(k)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">
              Complete months: {done.length === 0 ? 'none yet' : `${shortDay(periodStart(done[0]!, monthConfig))} to ${shortDay(periodEnd(done[done.length - 1]!, monthConfig))}`}. A month becomes an actual only
              after its last day.{ledgerTo ? ` Student loan repayments come from the loan ledger, which runs to ${format(parseISO(ledgerTo), 'd MMM yyyy')}.` : ''}{showForecast ? ' The outlook is complete months, this month’s forecast and the months to come.' : ' Forecasts are hidden.'}
            </p>
          </Card>
          </>
        )}
        {tab === 'grid' && (
          <>
          <p className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <span className="rounded border border-slate-200 px-2 py-0.5">Actual: from transactions</span>
            {showForecast && <span className="rounded border border-slate-200 bg-sky-50 px-2 py-0.5 italic">Forecast</span>}
            <span className="rounded border border-slate-200 bg-amber-50 px-2 py-0.5">{showForecast ? 'In progress: so far, of the month’s forecast' : 'In progress: so far'}</span>
            <span>
              Black figures are automatic (pay from Income &amp; tax, loan repayments from the loan settings); <span className="font-semibold text-blue-400">blue</span> ones are typed by hand.
            </span>
            <span>
              {manualOn ? 'Click any figure to change it, including the budget.' : 'Click a budget figure to change it.'} Transfers and uncategorised transactions do not count; <a className="underline" href="/transactions">categorise them</a>.
            </span>
          </p>
          {sections.map((s) => (
            <Card key={s.title} className="overflow-x-auto p-2">
              <h2 className="mb-1 text-sm font-semibold">
                {s.title} <span className="font-normal text-slate-500">(£, whole pounds)</span>
              </h2>
              <table className={`w-full text-[11px] leading-tight ${showForecast ? 'min-w-[56rem]' : 'min-w-[40rem]'}`}>
                <thead>
                  <tr className="text-left align-bottom text-slate-600">
                    <th className="py-1 pr-1">Category</th>
                    <th className="py-1 pr-1 text-right">Budget / month</th>
                    {shownMonths.map((m) => (
                      <th key={m} title={`${shortDay(periodStart(m, monthConfig))} to ${shortDay(periodEnd(m, monthConfig))}`} className={`px-0.5 py-1 text-right ${monthShade(m)}`}>
                        {monthLabel(m)} {m.slice(2, 4)}
                        <span className="block whitespace-nowrap text-[9px] font-normal">{shortDay(periodStart(m, monthConfig))} –</span>
                        <span className="block whitespace-nowrap text-[9px] font-normal">{shortDay(periodEnd(m, monthConfig))}</span>
                        <span className="block text-[9px] font-normal">{kindOfMonth(m)}</span>
                      </th>
                    ))}
                    <th className="py-1 pl-1 text-right">Done months</th>
                    <th className="py-1 pl-1 text-right" title="Complete months' actuals minus their budget: in brackets means below budget">
                      vs budget
                    </th>
                    {showForecast && <th className="py-1 pl-2 text-right">Year outlook</th>}
                    <th className="py-1 pl-1 text-right">Year budget</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {s.rows.map(({ c, perMonth, cells, planAnnual, ytdActual, ytdBudget, outlook, manualPlan, reset }) => (
                    <tr key={c.id} className="border-t border-slate-100">
                      <td className="py-1 pr-1">{c.name}</td>
                      <td className="py-1 pr-1 text-right">
                        {isBonus(c.name) ? (
                          '—'
                        ) : (
                          <PlanCell manual={manualPlan} onReset={reset} label={`${c.name} monthly budget`} value={planAnnual.div(12).toNumber()} disabled={savePlans.isPending || (!manualOn && !manualPlan)} onSave={(v) => savePlan(c.id, v * 12)} />
                        )}
                      </td>
                      {shownMonths.map((m) => {
                        const key = `${c.id}|${m}`
                        const cell = cells.get(m) as OutlookCell
                        const finished = done.includes(m)
                        const id = overrideId.get(key)
                        const soFar = m === current ? money(perMonth.get(m) ?? 0) : undefined
                        return (
                          <td key={m} className={`px-0.5 py-0.5 text-right ${monthShade(m)}`}>
                            <BudgetCell
                              label={`${c.name} ${m} ${finished ? 'actual' : 'forecast'}`}
                              cell={cell}
                              empty={finished && !perMonth.has(m)}
                              manual={finished ? id !== undefined : cell.source === 'override'}
                              soFar={soFar}
                              hideForecast={!showForecast}
                              readOnly={!manualOn}
                              onSave={(v) => (finished ? setOverride.mutate({ month: `${m}-01`, category_id: c.id, amount: v }) : saveForecast(key, v))}
                              onReset={() => (finished ? id && delOverride.mutate(id) : saveForecast(key, null))}
                            />
                          </td>
                        )
                      })}
                      <td className="py-1 pl-1 text-right">
                        <Whole value={ytdActual} />
                      </td>
                      <td className="py-1 pl-1 text-right">{ytdBudget ? <Whole value={ytdActual.minus(ytdBudget)} /> : '—'}</td>
                      {showForecast && (
                        <td className="py-1 pl-1 text-right font-medium">
                          <Whole value={outlook} />
                        </td>
                      )}
                      <td className="py-1 pl-1 text-right">
                        <PlanCell manual={manualPlan} onReset={reset} label={`${c.name} yearly budget`} value={planAnnual.toNumber()} disabled={savePlans.isPending || (!manualOn && !manualPlan)} onSave={(v) => savePlan(c.id, v)} />
                      </td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-300 font-semibold">
                    <td className="py-1 pr-1">Total</td>
                    <td className="py-1 pr-1 text-right">
                      <Whole value={sum(s.rows.filter((r) => !isBonus(r.c.name)).map((r) => r.planAnnual.div(12)))} />
                    </td>
                    {shownMonths.map((m) => (
                      <td key={m} className={`px-0.5 py-1 text-right ${monthShade(m)}`}>
                        <Whole value={sum(s.rows.map((r) => (!showForecast && m === current ? r.soFar : r.cells.get(m)?.value)))} />
                      </td>
                    ))}
                    <td className="py-1 pl-1 text-right">
                      <Whole value={sum(s.rows.map((r) => r.ytdActual))} />
                    </td>
                    <td className="py-1 pl-1 text-right">
                      <Whole value={sum(s.rows.map((r) => (r.ytdBudget ? r.ytdActual.minus(r.ytdBudget) : 0)))} />
                    </td>
                    {showForecast && (
                      <td className="py-1 pl-1 text-right">
                        <Whole value={sum(s.rows.map((r) => r.outlook))} />
                      </td>
                    )}
                    <td className="py-1 pl-1 text-right">
                      <Whole value={sum(s.rows.map((r) => r.planAnnual))} />
                    </td>
                  </tr>
                </tbody>
              </table>
            </Card>
          ))}

          <Card className="overflow-x-auto p-2">
            <h2 className="mb-1 text-sm font-semibold">
              What is left <span className="font-normal text-slate-500">(£, income less spending, then less what is set aside)</span>
            </h2>
            <table className={`w-full text-[11px] leading-tight tabular-nums ${showForecast ? 'min-w-[56rem]' : 'min-w-[40rem]'}`} aria-label="What is left">
              <thead>
                <tr className="text-right text-slate-600">
                  <th />
                  <th className="py-1 pr-1">Budget / month</th>
                  {shownMonths.map((m) => (
                    <th key={m} className={`px-0.5 py-1 ${monthShade(m)}`}>
                      {monthLabel(m)} {m.slice(2, 4)}
                    </th>
                  ))}
                  <th className="py-1 pl-1">Done months</th>
                  <th className="py-1 pl-1">vs budget</th>
                  {showForecast && <th className="py-1 pl-2">Year outlook</th>}
                  <th className="py-1 pl-1">Year budget</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: 'Disposable income', parts: [{ rows: incomeRows, sign: 1 }, { rows: expenseRows, sign: -1 }], bold: true },
                  { label: 'less invested', parts: [{ rows: rows.filter((r) => r.c.group === 'investments'), sign: 1 }], bold: false },
                  { label: 'less capital purchases', parts: [{ rows: rows.filter((r) => r.c.group === 'capital'), sign: 1 }], bold: false },
                  {
                    label: 'Savings (left over)',
                    parts: [
                      { rows: incomeRows, sign: 1 },
                      { rows: expenseRows, sign: -1 },
                      { rows: rows.filter((r) => r.c.group === 'investments' || r.c.group === 'capital'), sign: -1 },
                    ],
                    bold: true,
                  },
                ].map(({ label, parts, bold }) => {
                  const value = (pick: (r: (typeof rows)[number]) => Parameters<typeof money>[0] | undefined) =>
                    parts.reduce((a, part) => a.plus(sum(part.rows.map(pick)).times(part.sign)), money(0))
                  return (
                    <tr key={label} className={`border-t border-slate-200 text-right ${bold ? 'font-semibold' : ''}`}>
                      <td className="py-1 pr-1 text-left">{label}</td>
                      <td className="py-1 pr-1">
                        <Whole value={value(monthly)} />
                      </td>
                      {shownMonths.map((m) => (
                        <td key={m} className={`px-0.5 py-1 ${monthShade(m)}`}>
                          {done.includes(m) && !dataMonths.includes(m) ? (
                            <span className="font-normal text-slate-400">–</span>
                          ) : (
                            <Whole value={value((r) => (!showForecast && m === current ? r.soFar : r.cells.get(m)?.value))} />
                          )}
                        </td>
                      ))}
                      <td className="py-1 pl-1">
                        <Whole value={value((r) => r.ytdActual)} />
                      </td>
                      <td className="py-1 pl-1">
                        <Whole value={value((r) => (r.ytdBudget ? r.ytdActual.minus(r.ytdBudget) : 0))} />
                      </td>
                      {showForecast && (
                        <td className="py-1 pl-1">
                          <Whole value={value((r) => r.outlook)} />
                        </td>
                      )}
                      <td className="py-1 pl-1">
                        <Whole value={value((r) => r.planAnnual)} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Card>

          </>
        )}
        {tab === 'settings' && (
          <>
          <Card className={`flex flex-wrap items-center gap-3 p-3 text-sm ${manualOn ? '' : 'border-amber-300 bg-amber-50'}`}>
            <label className="flex items-center gap-2 font-medium">
              <input
                type="checkbox"
                checked={manualOn}
                disabled={setAssumption.isPending}
                onChange={(e) => setAssumption.mutate({ key: 'budget_manual_enabled', value_type: 'text', value_text: e.target.checked ? 'yes' : 'no', notes: 'Hand-typed budget figures count' })}
              />
              Allow manual overrides
            </label>
            <span className="text-slate-600">
              {manualOn
                ? 'Typed actuals and forecasts count, in blue, and take the place of the automatic figures.'
                : 'Transactions only: actuals come from the transaction feed, and anything typed earlier (including the workbook’s monthly figures) is kept but not used. Budget amounts can still be edited.'}
            </span>
          </Card>
          {showForecast && (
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
              <p className="mt-2 text-xs text-slate-500">Bonuses are forecast in the month they are paid. A forecast you type into a cell wins over these.</p>
            </Card>
          )}
          <MonthSettings
            config={monthConfig}
            currentMonth={thisMonth}
            saving={setAssumption.isPending}
            onSave={(next) => setAssumption.mutate({ key: 'month_start_rules', value_type: 'text', value_text: JSON.stringify(next), notes: 'When the household month starts' })}
          />

          <CategoryManager />
          </>
        )}
      </PageTabs>
    </div>
  )
}
