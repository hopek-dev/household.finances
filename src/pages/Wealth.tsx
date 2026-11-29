import { TaxRatesWarning } from '@/components/TaxRatesWarning'
import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { ChartCard, Trend } from '@/components/charts'
import { axisProps, axisTitle, gridProps, legendProps, tooltipProps } from '@/components/charts'
import { useState, type ReactNode } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  today,
  useAccounts,
  useAssumptionRows,
  useBudgetLinks,
  useSetAssumption,
  useBudgetPlanLines,
  useDeleteScenario,
  useIncomeSources,
  useLoans,
  useLoanTransactions,
  usePensionPots,
  usePlannedInvestments,
  usePlannedSales,
  useRates,
  useSaveScenario,
  useScenarios,
  useSnapshots,
  useTaxYears,
} from '@/lib/data'
import {
  addMonthsToYm,
  budgetMonths,
  packageAt,
  parsePayChanges,
  payByMonth,
  type IncomeRow,
  isSetAside,
  effectiveBudget,
  budgetYearOf,
  currentAssumptions,
  loanPlan,
  numAssumption,
  planTotals,
  potEmployerMonthly,
  projectWealth,
  studentLoanYearEnds,
  summariseNetWorth,
  toBalances,
  valueAccounts,
  type WealthYear,
} from '@/lib/finance'
import { formatCompactGBP, money } from '@/lib/money'
import { Money } from '@/components/ui/money'
import { loanLabel } from '@/lib/loan-statement'

const YEARS = 30
const MILESTONES = [0, 1, 2, 3, 5, 10, 15, 20, 25, 30]

interface Knobs {
  investment_growth: string
  income_growth: string
  inflation: string
  cash_buffer_months: string
}

type Inputs = {
  accounts: Parameters<typeof valueAccounts>[0]
  snapshots: Parameters<typeof valueAccounts>[1]
  rates: Parameters<typeof valueAccounts>[2]
  assumptionRows: Parameters<typeof currentAssumptions>[0]
  loanList: { id: string; name: string; loan_number?: string | null; open_date: string; opening_balance: number }[]
  loanTxns: { loan_id: string; date?: string; principal: number; interest: number; fees: number }[]
  sales: { proceeds: number; sale_month: number }[]
  pots: { owner: string; your_monthly: number; employer_monthly: number; employer_pct_of_base: number | null }[]
  income: IncomeRow[]
  taxYears: Parameters<typeof payByMonth>[4]
  planLines: { kind: 'income' | 'expense'; plan_annual: number }[]
  /** The budget's mortgage line for the year, when there is one. */
  budgetMortgage: number | null
  plannedInvestments: { month: string; amount: number }[]
  knobs: Knobs | null
}

/** Everything the projection needs, built from live data. Throws one readable error if an input is missing. */
function computeWealth(i: Inputs) {
  const a = currentAssumptions(i.assumptionRows, today())
  const usd = i.rates.USD
  if (!usd) throw new Error('No USD rate on the FX page: add one to value the USD loans in pounds.')
  if (i.planLines.length === 0) throw new Error('No budget plan for this year yet: import the workbook or add plan lines. The projection needs your planned savings.')

  const valued = valueAccounts(i.accounts, i.snapshots, i.rates)
  const nw = summariseNetWorth(toBalances(valued), Object.fromEntries(Object.entries(i.rates).map(([c, r]) => [c, r.rate])))
  const mortgage = valued.find((v) => v.account.name === 'Mortgage' && v.account.is_active)?.gbp ?? money(0)

  const balances = i.loanList.map((l) => i.loanTxns.filter((t) => t.loan_id === l.id).reduce((s, t) => s.plus(t.principal).plus(t.interest).plus(t.fees), money(l.opening_balance)).times(usd.rate))
  const [b1, b2] = balances
  if (!b1 || !b2) throw new Error('Expected two UAS loans')
  const plan = loanPlan({
    hopeLoan1Gbp: b1,
    hopeLoan2Gbp: b2,
    vanessaGbp: valued.find((v) => v.account.name === 'Vanessa Student Loan')?.gbp ?? null,
    assumptions: a,
    sales: i.sales,
    today: today(),
  })
  const loanBalances = studentLoanYearEnds(plan, YEARS)

  const totals = planTotals(i.planLines)
  const changes = parsePayChanges(a.get('pay_changes'))
  const thisMonth = today().slice(0, 7)
  const baseSalary = (person: string) => packageAt(i.income, changes, person, thisMonth).salary
  // The budget gives this year's take-home. A pay change makes later years differ from it by this much.
  const payOver = (months: string[]) =>
    ['Hope', 'Vanessa'].reduce(
      (total, person) => [...payByMonth(months, i.income, changes, person, i.taxYears).values()].reduce((s, m) => s.plus(m.netSalary).plus(m.netBonus), total),
      money(0),
    )
  const budgetYearPay = payOver(budgetMonths(budgetYearOf(today())))
  const payChangeSavings = changes.length === 0 ? [] : Array.from({ length: YEARS }, (_, y) => payOver(Array.from({ length: 12 }, (_, m) => addMonthsToYm(thisMonth, 12 * y + m + 1))).minus(budgetYearPay))
  const pensionMonthly = i.pots.reduce((s, p) => s.plus(p.your_monthly).plus(potEmployerMonthly(p, baseSalary(p.owner))), money(0))
  const planned = i.plannedInvestments.reduce((s, m) => s.plus(m.amount), money(0))

  const k = i.knobs
  const knob = (key: keyof Knobs) => (k && k[key].trim() !== '' && Number.isFinite(Number(k[key])) ? money(k[key]) : numAssumption(a, key))
  const investmentGrowth = knob('investment_growth')
  const inflation = knob('inflation')
  const incomeGrowth = knob('income_growth')
  const bufferMonths = knob('cash_buffer_months').toNumber()

  const sold = i.sales.filter((s) => s.proceeds > 0)
  const years = projectWealth({
    start: {
      cash: nw.byType.cash,
      investments: nw.byType.stocks_shares,
      pensions: nw.byType.pension,
      home: nw.byType.property,
      otherProperty: nw.byType.other_property,
      mortgage,
      studentLoans: loanBalances[0] ?? money(0),
    },
    years: YEARS,
    rates: {
      cash: numAssumption(a, 'cash_growth'),
      investment: investmentGrowth,
      pension: k ? investmentGrowth : numAssumption(a, 'pension_growth'),
      home: numAssumption(a, 'home_growth'),
      otherProperty: numAssumption(a, 'other_property_growth'),
      mortgage: numAssumption(a, 'mortgage_rate'),
      inflation,
      incomeGrowth,
    },
    cashBufferMonths: bufferMonths,
    monthlyExpenses: totals.monthlyExpenses,
    annualNetSavings: totals.annualNetSavings,
    plannedInvestments: planned,
    payChangeSavings,
    pensionContributionMonthly: pensionMonthly,
    mortgagePayment: i.budgetMortgage !== null ? money(i.budgetMortgage).div(12) : numAssumption(a, 'mortgage_monthly_payment'),
    hopeLoanPayment: plan.monthlyPayment,
    hopeLoanPayoffMonth: plan.hope.monthsToPayoff,
    studentLoanBalances: loanBalances,
    sales: sold.map((s) => ({ month: s.sale_month, valueToday: s.proceeds, toInvestments: plan.scenario === 'stocks_shares' })),
    saleMode: 'sale-month',
    formula: 'uniform',
  })
  const defaults: Knobs = {
    investment_growth: numAssumption(a, 'investment_growth').toString(),
    income_growth: numAssumption(a, 'income_growth').toString(),
    inflation: numAssumption(a, 'inflation').toString(),
    cash_buffer_months: numAssumption(a, 'cash_buffer_months').toString(),
  }
  // What today's student-loan figure is made of, so it can be checked against statements and the Accounts page.
  const lastTxn = (id: string) => i.loanTxns.filter((t) => t.loan_id === id).reduce((m, t) => ((t.date ?? '') > m ? (t.date ?? '') : m), '')
  const loanParts = i.loanList.map((l, n) => ({ name: loanLabel(l), usd: balances[n]!.div(usd.rate), gbp: balances[n]!, asOf: lastTxn(l.id) }))
  const vanessaAccount = valued.find((v) => v.account.name === 'Vanessa Student Loan')
  const usdRate = { rate: usd.rate, asOf: usd.asOf }
  return { years, plan, totals, planned, pensionMonthly, defaults, loanParts, vanessaAccount, usdRate }
}

const asRow = (y: WealthYear) => ({ year: y.year, nw: y.netWorth.toDecimalPlaces(0).toNumber(), real: y.realNetWorth.toDecimalPlaces(0).toNumber() })

const TABS = [
  { key: 'projection', label: 'Projection' },
  { key: 'assumptions', label: 'What if' },
  { key: 'table', label: 'Year by year' },
  { key: 'scenarios', label: 'Scenarios' },
] as const

export function Wealth() {
  const [tab, setTab] = usePageTab(TABS)
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const { rates, isLoading: ratesLoading, error: ratesError } = useRates()
  const assumptionRows = useAssumptionRows()
  const loans = useLoans()
  const loanTxns = useLoanTransactions()
  const sales = usePlannedSales()
  const pots = usePensionPots()
  const income = useIncomeSources()
  const taxYears = useTaxYears()
  const planLines = useBudgetPlanLines(budgetYearOf(today()))
  const plannedInvestments = usePlannedInvestments()
  const scenarios = useScenarios()
  const links = useBudgetLinks(budgetYearOf(today()))
  const setAssumption = useSetAssumption()
  const save = useSaveScenario()
  const del = useDeleteScenario()
  const [knobs, setKnobs] = useState<Knobs | null>(null)
  const [name, setName] = useState('')

  const queries = [accounts, snapshots, assumptionRows, loans, loanTxns, sales, pots, income, taxYears, planLines, plannedInvestments, scenarios]
  const error = queries.find((q) => q.error)?.error ?? ratesError ?? links.error
  if (queries.some((q) => q.isLoading) || ratesLoading || links.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const year = budgetYearOf(today())
  // Planned investments are a year's worth from May, as the workbook laid them out; a calendar year would count only part of them.
  const monthSet = new Set(Array.from({ length: 12 }, (_, i) => `${addMonthsToYm(`${year}-05`, i)}-01`))
  const effective = effectiveBudget(year, planLines.data ?? [], links.linked, links.overrides)
  const kindOf = new Map(links.categories.map((c) => [c.id, c.kind]))
  // Money set aside is not spending, so it stays out of the projection's savings and spending figures.
  const setAside = new Map(links.categories.filter(isSetAside).map((c) => [c.id, c.group]))
  const lines = [...effective.values()]
    .filter((l) => kindOf.has(l.category_id) && !setAside.has(l.category_id))
    .map((l) => ({ kind: kindOf.get(l.category_id)!, plan_annual: l.plan_annual }))
  const investmentBudget = [...effective.values()].filter((l) => setAside.get(l.category_id) === 'savings').reduce((a, l) => a + l.plan_annual, 0)
  const useBudget = currentAssumptions(assumptionRows.data ?? [], today()).get('wealth_investments_from_budget') === 'yes'
  const mortgageId = links.categories.find((c) => c.name === 'Mortgage')?.id
  let view: ReturnType<typeof computeWealth> | null = null
  let failure: unknown = null
  try {
    view = computeWealth({
      accounts: accounts.data ?? [],
      snapshots: snapshots.data ?? [],
      rates,
      assumptionRows: assumptionRows.data ?? [],
      loanList: loans.data ?? [],
      loanTxns: loanTxns.data ?? [],
      sales: sales.data ?? [],
      // An archived pension's contributions stop counting.
      pots: (pots.data ?? []).filter((p) => accounts.data?.find((a) => a.id === p.account_id)?.is_active !== false),
      income: income.data ?? [],
      taxYears: taxYears.data ?? [],
      planLines: (planLines.data ?? []).length > 0 ? lines : [],
      budgetMortgage: mortgageId ? (effective.get(mortgageId)?.plan_annual ?? null) : null,
      plannedInvestments: useBudget ? [{ month: `${year}-01-01`, amount: investmentBudget }] : (plannedInvestments.data ?? []).filter((m) => monthSet.has(m.month)),
      knobs,
    })
  } catch (e) {
    failure = e
  }
  if (!view) {
    return (
      <div className="flex flex-col gap-4">
        <h1>Wealth model</h1>
        <ErrorNote error={failure} />
      </div>
    )
  }

  const { years, plan, totals, planned, pensionMonthly, defaults, loanParts, vanessaAccount, usdRate } = view
  const shown = knobs ?? defaults
  const set = (key: keyof Knobs, v: string) => setKnobs({ ...shown, [key]: v })
  const saved = (scenarios.data ?? []).filter((x) => (x.assumptions as { type?: string } | null)?.type !== 'student_loan')
  const chart = years.map(asRow)
  const nwByYear = Object.fromEntries(years.map((y) => [y.year, y.netWorth.toDecimalPlaces(0).toNumber()]))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Wealth model" description="Where net worth could be, from today's balances, your budget and the growth assumptions." />
      <TaxRatesWarning year={year} />






      <PageTabs tabs={TABS} active={tab} onChange={setTab} label="Wealth model views">
        {tab === 'projection' && (
          <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[5, 10, 20, 30].map((y) => (
              <Card key={y} className="p-4">
                <p className="text-sm text-slate-600">Net worth in {y} years</p>
                <p className="mt-1 text-lg font-semibold tracking-tight tabular-nums break-words sm:text-2xl"><Money value={years[y]!.netWorth.toDecimalPlaces(0)} compact /></p>
                <p className="text-xs text-slate-500"><Money value={years[y]!.realNetWorth} /> in today&apos;s money</p>
              </Card>
            ))}
          </div>
          <Card>
            <h2 className="mb-2 font-semibold">Net worth over time</h2>
            <div className="h-72" role="img" aria-label="Line chart of projected net worth, nominal and in today's money, over 30 years">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="year" {...axisProps} height={40} label={axisTitle('Years from now', 'x')} />
                  <YAxis tickFormatter={formatCompactGBP} width={68} {...axisProps} axisLine={false} label={axisTitle('Pounds', 'y')} />
                  <Tooltip {...tooltipProps} labelFormatter={(y) => `Year ${y}`} />
                  <Legend {...legendProps} />
                  <Line type="monotone" dataKey="nw" name="Net worth" stroke="var(--series-1)" strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="real" name="In today's money" stroke="var(--series-3)" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Planned savings <Money value={totals.annualNetSavings} /> a year (of which <Money value={planned} /> invested), spending <Money value={totals.monthlyExpenses} /> a month, pension contributions{' '}
              <Money value={pensionMonthly} /> a month. Cash is held at the buffer and the surplus is invested. Hope&apos;s loan clears in {plan.hope.monthsToPayoff} months and the freed-up payment
              then goes to savings (the workbook dropped it after year 14). Planned asset sales {plan.scenario === 'debt_paydown' ? 'repay the loan' : 'are invested'}.
            </p>
          </Card>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard title="What your assets are made of" subtitle="Projected value of each kind of asset">
              <Trend
                stacked
                data={years.map((y) => ({
                  year: y.year,
                  home: y.home.toDecimalPlaces(0).toNumber(),
                  pensions: y.pensions.toDecimalPlaces(0).toNumber(),
                  investments: y.investments.toDecimalPlaces(0).toNumber(),
                  other: y.otherProperty.toDecimalPlaces(0).toNumber(),
                  cash: y.cash.toDecimalPlaces(0).toNumber(),
                }))}
                x="year"
                xTitle="Years from now"
                series={[
                  { key: 'home', name: 'Home' },
                  { key: 'pensions', name: 'Pensions' },
                  { key: 'investments', name: 'Investments' },
                  { key: 'other', name: 'Other property' },
                  { key: 'cash', name: 'Cash' },
                ]}
                label="Stacked area chart of projected assets by kind over 30 years"
              />
            </ChartCard>
            <ChartCard title="Debts running down" subtitle="Mortgage and student loans">
              <Trend
                data={years.map((y) => ({ year: y.year, mortgage: y.mortgage.toDecimalPlaces(0).toNumber(), loans: y.studentLoans.toDecimalPlaces(0).toNumber() }))}
                x="year"
                xTitle="Years from now"
                series={[
                  { key: 'mortgage', name: 'Mortgage' },
                  { key: 'loans', name: 'Student loans' },
                ]}
                label="Line chart of projected mortgage and student loan balances"
              />
            </ChartCard>
          </div>
          </>
        )}
        {tab === 'assumptions' && (
          <>
          <Card>
            <h2 className="mb-2 font-semibold">What if…</h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {(
                [
                  ['investment_growth', 'Investment growth (fraction, 0.10 = 10%)'],
                  ['income_growth', 'Income growth'],
                  ['inflation', 'Inflation'],
                  ['cash_buffer_months', 'Cash buffer (months)'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-slate-700">{label}</span>
                  <Input inputMode="decimal" value={shown[key]} onChange={(e) => set(key, e.target.value)} />
                </label>
              ))}
              <div className="flex items-end">
                <Button variant="outline" disabled={knobs === null} onClick={() => setKnobs(null)}>
                  Reset to settings
                </Button>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Changing investment growth also changes pension growth in the projection (the workbook links them). Other rates and the budget come from Settings and the budget plan.
            </p>
            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!name.trim()) return
                save.mutate({ name: name.trim(), assumptions: { ...shown, saleScenario: plan.scenario }, results: { netWorth: nwByYear } }, { onSuccess: () => setName('') })
              }}
            >
              <label className="flex flex-col gap-1 text-sm">
                <span className="font-medium text-slate-700">Save this projection as a scenario</span>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Cautious 6% growth" className="w-72" />
              </label>
              <Button type="submit" disabled={!name.trim() || save.isPending}>
                Save scenario
              </Button>
            </form>
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={useBudget}
                disabled={setAssumption.isPending || (!useBudget && investmentBudget <= 0)}
                onChange={(e) => setAssumption.mutate({ key: 'wealth_investments_from_budget', value_type: 'text', value_text: e.target.checked ? 'yes' : 'no', notes: 'Planned investments come from the budget' })}
              />
              Take planned investments from the budget’s savings and investments section (<Money value={investmentBudget} /> a year)
            </label>
            <ErrorNote error={save.error ?? del.error ?? setAssumption.error} />
          </Card>
          </>
        )}
        {tab === 'table' && (
          <>
          <Card className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-sm tabular-nums">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="py-1">Year</th>
                  {['Cash', 'Investments', 'Pensions', 'Home', 'Other property', 'Mortgage', 'Student loans', 'Net worth'].map((h) => (
                    <th key={h} className="py-1 text-right">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {MILESTONES.map((m) => {
                  const y = years[m]!
                  return (
                    <tr key={m} className="border-t border-slate-100">
                      <td className="py-1">{m === 0 ? 'Now' : m}</td>
                      {[y.cash, y.investments, y.pensions, y.home, y.otherProperty, y.mortgage, y.studentLoans].map((v, idx) => (
                        <td key={idx} className="py-1 text-right">
                          <Money value={v} />
                        </td>
                      ))}
                      <td className="py-1 text-right font-medium"><Money value={y.netWorth} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </Card>
          <Card className="overflow-x-auto text-sm">
            <h2 className="mb-2 font-semibold">Student loans now: what the figure is made of</h2>
            <table className="w-full max-w-3xl tabular-nums" aria-label="Student loans today">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="py-1">Loan</th>
                  <th className="py-1">From</th>
                  <th className="py-1 text-right">Dollars</th>
                  <th className="py-1 text-right">Pounds</th>
                </tr>
              </thead>
              <tbody>
                {loanParts.map((l) => (
                  <tr key={l.name} className="border-t border-slate-100">
                    <td className="py-1">{l.name}</td>
                    <td className="py-1">Loan ledger{l.asOf ? ` to ${l.asOf}` : ''}</td>
                    <td className="py-1 text-right"><Money value={l.usd} currency="USD" /></td>
                    <td className="py-1 text-right"><Money value={l.gbp} /></td>
                  </tr>
                ))}
                <tr className="border-t border-slate-100">
                  <td className="py-1">Vanessa Student Loan</td>
                  <td className="py-1">Accounts balance{vanessaAccount?.asOf ? ` of ${vanessaAccount.asOf}` : ''}</td>
                  <td />
                  <td className="py-1 text-right"><Money value={vanessaAccount?.gbp ?? 0} /></td>
                </tr>
                <tr className="border-t border-slate-300 font-semibold">
                  <td className="py-1" colSpan={3}>Total used in “Now”</td>
                  <td className="py-1 text-right"><Money value={years[0]!.studentLoans} /></td>
                </tr>
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">
              Dollars are converted at £{usdRate.rate.toString()} per $, set on {usdRate.asOf} (change it on the FX page).
            </p>
          </Card>
          </>
        )}
        {tab === 'scenarios' && (
          <>
          {saved.length > 0 && (
            <Card className="overflow-x-auto">
              <h2 className="mb-2 font-semibold">Saved scenarios</h2>
              <table className="w-full min-w-[40rem] text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1">Scenario</th>
                    {[5, 10, 20, 30].map((y) => (
                      <th key={y} className="py-1 text-right">
                        Year {y}
                      </th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-t border-slate-100 font-medium">
                    <td className="py-1">This projection</td>
                    {[5, 10, 20, 30].map((y) => (
                      <td key={y} className="py-1 text-right">
                        <Money value={nwByYear[y] ?? 0} />
                      </td>
                    ))}
                    <td />
                  </tr>
                  {saved.map((s) => {
                    const nw = ((s.results as { netWorth?: Record<string, number> } | null)?.netWorth ?? {}) as Record<string, number>
                    return (
                      <tr key={s.id} className="border-t border-slate-100">
                        <td className="py-1">
                          {s.name}
                          <span className="block text-xs text-slate-500">{summarise(s.assumptions)}</span>
                        </td>
                        {[5, 10, 20, 30].map((y) => (
                          <td key={y} className="py-1 text-right">
                            {nw[String(y)] !== undefined ? <Money value={nw[String(y)]!} /> : '—'}
                            {nw[String(y)] !== undefined && <span className="block text-xs text-slate-500">{diff(nw[String(y)]!, nwByYear[y] ?? 0)}</span>}
                          </td>
                        ))}
                        <td className="py-1 text-right">
                          <Button size="sm" variant="ghost" onClick={() => del.mutate(s.id)}>
                            Delete
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-slate-500">Small differences under each saved figure are against this projection. A scenario keeps the results it was saved with, not the inputs of today.</p>
            </Card>
          )}
          {saved.length === 0 && <Card className="text-sm text-slate-500">No saved scenarios yet. Save one from the What if tab.</Card>}
          </>
        )}
      </PageTabs>
    </div>
  )
}

function diff(saved: number, current: number): ReactNode {
  const d = saved - current
  if (d === 0) return 'same'
  return d > 0 ? (
    <>
      +<Money value={d} />
    </>
  ) : (
    <Money value={d} />
  )
}

function summarise(a: unknown): string {
  const o = (a ?? {}) as Record<string, string>
  const parts = [
    o.investment_growth && `invest ${(Number(o.investment_growth) * 100).toFixed(1)}%`,
    o.income_growth && `income ${(Number(o.income_growth) * 100).toFixed(1)}%`,
    o.inflation && `inflation ${(Number(o.inflation) * 100).toFixed(1)}%`,
    o.cash_buffer_months && `buffer ${o.cash_buffer_months}m`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : (o.note ?? '')
}
