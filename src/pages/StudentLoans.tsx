import { axisProps, axisTitle, gridProps, legendProps, tooltipProps } from '@/components/charts'
import type { ReactNode } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { TabPanel, Tabs, type TabDef } from '@/components/ui/tabs'
import { LoanLedger, LoanMonthly, LoanSchedule } from '@/components/LoanTables'
import { LoanStatements } from '@/components/LoanStatements'
import { loanLabel } from '@/lib/loan-statement'
import { LoanNumbers } from '@/components/LoanNumbers'
import { LoanFeedCheck } from '@/components/LoanFeedCheck'
import { LoanWhatIf } from '@/components/LoanWhatIf'
import {
  today,
  useAccounts,
  useAssumptionRows,
  useLoans,
  useLoanTransactions,
  usePlannedSales,
  useRates,
  useSetAssumption,
  useSnapshots,
} from '@/lib/data'
import {
  averageImpliedApr,
  blendedLoanRate,
  currentAssumptions,
  loanPlan,
  parseLumpOverrides,
  numAssumption,
  payoffScenarios,
  rollForwardLoan,
  scheduleMonthLabel,
  valueAccounts,
} from '@/lib/finance'
import type { PlanBase } from '@/lib/loan-whatif'
import { formatCompactGBP, money } from '@/lib/money'
import { Money, Percent } from '@/components/ui/money'

const pct = (d: { toNumber(): number } | null) => (d ? <Percent value={d.toNumber()} decimals={3} /> : '—')

type TabKey = 'overview' | 'ledger' | 'monthly' | 'schedule' | 'whatif' | 'upload'
const TABS: TabDef<TabKey>[] = [
  { key: 'overview', label: 'Overview' },
  { key: 'ledger', label: 'Ledger' },
  { key: 'monthly', label: 'Monthly summary' },
  { key: 'schedule', label: 'Repayment schedule' },
  { key: 'whatif', label: 'What-if' },
  { key: 'upload', label: 'Upload statements' },
]

interface LoanInputs {
  loanList: { id: string; name: string; open_date: string; opening_balance: number }[]
  allTxns: { loan_id: string; date: string; description: string; principal: number; interest: number; fees: number }[]
  accounts: Parameters<typeof valueAccounts>[0]
  snapshots: Parameters<typeof valueAccounts>[1]
  rates: Parameters<typeof valueAccounts>[2]
  assumptionRows: Parameters<typeof currentAssumptions>[0]
  sales: { proceeds: number; sale_month: number }[]
}

/** Everything the page shows, computed in one place so a missing assumption or rate becomes one readable error. */
function computeLoanView({ loanList, allTxns, accounts, snapshots, rates, assumptionRows, sales }: LoanInputs) {
  const a = currentAssumptions(assumptionRows, today())
  const usd = rates.USD
  if (!usd) throw new Error('No USD rate on the FX page: add one to value the USD loans in pounds.')
  const asOf = allTxns.reduce((m, t) => (t.date > m ? t.date : m), '')

  // Balances and implied rates per UAS loan (USD)
  const perLoan = loanList.map((l) => {
    const mine = allTxns.filter((t) => t.loan_id === l.id)
    const balanceUsd = mine.reduce((s, t) => s.plus(t.principal).plus(t.interest).plus(t.fees), money(l.opening_balance))
    const months = rollForwardLoan(
      mine.map((t) => ({ ...t, loanId: l.id })),
      l.id,
      l.open_date,
      asOf || l.open_date,
      l.opening_balance,
    )
    return { loan: l, balanceUsd, balanceGbp: balanceUsd.times(usd.rate), apr: asOf ? averageImpliedApr(months, asOf) : null }
  })
  const suggested = blendedLoanRate(perLoan.map((p) => ({ apr: p.apr, balance: p.balanceUsd })))
  const modelRate = numAssumption(a, 'hope_loan_rate')

  // The schedules (shared with the wealth model and the what-if tab)
  const [l1, l2] = perLoan
  if (!l1 || !l2) throw new Error('Expected two UAS loans')
  const vAccount = valueAccounts(accounts, snapshots, rates).find((v) => v.account.name === 'Vanessa Student Loan')
  const vanessaGbp = vAccount?.gbp ?? null
  const plan = loanPlan({ hopeLoan1Gbp: l1.balanceGbp, hopeLoan2Gbp: l2.balanceGbp, vanessaGbp, assumptions: a, sales, today: today() })
  const { start, firstLumpMonth, scenario, monthlyPayment, annualLump, hope, vanessa, vanessaStartMonth } = plan
  const hopeTotalGbp = l1.balanceGbp.plus(l2.balanceGbp)
  const vanessaClearedAt = vanessa ? vanessa.months.findIndex((m) => m.closing.isZero()) + 1 : 0

  const scenarios = payoffScenarios({
    balance: hopeTotalGbp,
    annualRate: modelRate,
    targetMonths: numAssumption(a, 'loan_payoff_target_months').toNumber(),
    currentMonthly: monthlyPayment,
    currentLump: annualLump,
    firstLumpMonth,
  })

  const chart = Array.from({ length: Math.min(120, Math.max(hope.monthsToPayoff + 12, vanessaClearedAt || 0)) }, (_, i) => ({
    month: scheduleMonthLabel(start, i + 1),
    Hope: hope.months[i]?.closing.toDecimalPlaces(0).toNumber() ?? 0,
    Vanessa: vanessa?.months[i]?.closing.toDecimalPlaces(0).toNumber() ?? 0,
  }))
  // Inputs the what-if tab re-runs the plan from
  const whatIfBase: PlanBase = { loan1Usd: l1.balanceUsd, loan2Usd: l2.balanceUsd, usdRate: usd.rate, vanessaGbp, assumptions: a, sales, today: today() }
  return { a, asOf, perLoan, l1, l2, suggested, modelRate, start, firstLumpMonth, scenario, monthlyPayment, annualLump, hope, hopeTotalGbp, vanessa, vanessaStartMonth, vanessaClearedAt, scenarios, chart, whatIfBase }
}

function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
    </Card>
  )
}

export function StudentLoans() {
  const [params, setParams] = useSearchParams()
  const loans = useLoans()
  const txns = useLoanTransactions()
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const { rates, isLoading: ratesLoading, error: ratesError } = useRates()
  const assumptionRows = useAssumptionRows()
  const sales = usePlannedSales()
  const setAssumption = useSetAssumption()

  const tabParam = params.get('tab')
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : 'overview'
  const setTab = (k: TabKey) => setParams(k === 'overview' ? {} : { tab: k }, { replace: true })

  const error = loans.error ?? txns.error ?? accounts.error ?? snapshots.error ?? ratesError ?? assumptionRows.error ?? sales.error
  if (loans.isLoading || txns.isLoading || accounts.isLoading || snapshots.isLoading || ratesLoading || assumptionRows.isLoading || sales.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const loanList = loans.data ?? []
  const allTxns = txns.data ?? []
  if (loanList.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <h1>Student loans</h1>
        <Card>No loans yet. Import the workbook (README) to bring in the UAS loans and their transactions.</Card>
      </div>
    )
  }

  const tableLoans = loanList.map((l) => ({ id: l.id, name: l.name, loan_number: l.loan_number, currency: l.currency, open_date: l.open_date, opening_balance: l.opening_balance }))
  const upload = (
    <LoanStatements loans={loanList.map((l) => ({ id: l.id, name: l.name, loan_number: l.loan_number, currency: l.currency, opening_balance: l.opening_balance, statement_mapping: l.statement_mapping }))} ledger={allTxns} />
  )

  let view: ReturnType<typeof computeLoanView> | null = null
  let failure: unknown = null
  try {
    view = computeLoanView({
      loanList,
      allTxns,
      accounts: accounts.data ?? [],
      snapshots: snapshots.data ?? [],
      rates,
      assumptionRows: assumptionRows.data ?? [],
      sales: sales.data ?? [],
    })
  } catch (e) {
    failure = e
  }

  const header = (
    <div>
      <h1>Student loans</h1>
      {view && <p className="mt-1 text-sm text-slate-600">Ledger as of {view.asOf || 'no transactions yet'}. Amounts in dollars are the loans as held; pounds use today&apos;s FX rate.</p>}
    </div>
  )

  if (!view) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <ErrorNote error={failure} />
        {upload}
      </div>
    )
  }
  const lumpOverrides = parseLumpOverrides(view.a.get('hope_lump_overrides'))
  const { a, perLoan, l1, l2, suggested, modelRate, start, firstLumpMonth, scenario, monthlyPayment, annualLump, hope, hopeTotalGbp, vanessa, vanessaStartMonth, vanessaClearedAt, scenarios, chart, whatIfBase } = view

  return (
    <div className="flex flex-col gap-4">
      {header}
      <Tabs tabs={TABS} active={tab} onChange={setTab} label="Student loan sections">
        <TabPanel id={tab}>
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Hope: UAS balance" value={<Money value={l1.balanceUsd.plus(l2.balanceUsd)} currency="USD" />} sub={<Money value={hopeTotalGbp} />} />
                <Stat label="Hope: cleared" value={scheduleMonthLabel(start, hope.monthsToPayoff)} sub={`${hope.monthsToPayoff} months from ${start}`} />
                <Stat label="Hope: interest to clear" value={<Money value={hope.totalInterest} />} />
                <Stat
                  label="Vanessa: repayments"
                  value={!vanessa ? 'no balance' : !vanessaStartMonth ? 'Start date not set' : vanessaClearedAt > 0 ? `Cleared ${scheduleMonthLabel(start, vanessaClearedAt)}` : 'Not cleared in 20 years'}
                  sub={!vanessa ? undefined : vanessaStartMonth ? `paying from ${scheduleMonthLabel(start, vanessaStartMonth)}` : 'interest adds to her balance until a start is set'}
                />
              </div>


              <LoanFeedCheck loans={tableLoans} ledger={allTxns} />

              <Card>
                <h2 className="mb-3 text-base font-semibold">Balance over time</h2>
                <div className="h-80" role="img" aria-label="Line chart of Hope's and Vanessa's student loan balances by month">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chart} margin={{ left: 8, right: 8 }}>
                      <CartesianGrid {...gridProps} />
                      <XAxis dataKey="month" {...axisProps} minTickGap={32} height={40} label={axisTitle('Month', 'x')} />
                      <YAxis tickFormatter={formatCompactGBP} width={80} {...axisProps} axisLine={false} label={axisTitle('Pounds', 'y')} />
                      <Tooltip {...tooltipProps} />
                      <Legend {...legendProps} />
                      <Line strokeWidth={2} type="monotone" dataKey="Hope" stroke="var(--series-1)" dot={false} />
                      <Line type="monotone" dataKey="Vanessa" stroke="var(--series-2)" dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card>
                  <h2 className="mb-3 text-base font-semibold">Interest rate</h2>
                  <table className="w-full text-sm tabular-nums">
                    <thead>
                      <tr className="text-left text-slate-600">
                        <th className="py-1">Loan</th>
                        <th className="py-1 text-right">Balance</th>
                        <th className="py-1 text-right">12-month APR</th>
                      </tr>
                    </thead>
                    <tbody>
                      {perLoan.map((p) => (
                        <tr key={p.loan.id} className="border-t border-slate-100">
                          <td className="py-1.5">{loanLabel(p.loan)}</td>
                          <td className="py-1.5 text-right"><Money value={p.balanceUsd} currency={'USD'} /></td>
                          <td className="py-1.5 text-right">{pct(p.apr)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-3 text-sm">
                    Ledger rate (weighted by balance): <strong>{pct(suggested)}</strong>. Rate the model uses: <strong>{pct(modelRate)}</strong>.
                  </p>
                  {suggested && suggested.minus(modelRate).abs().gt(0.00001) && (
                    <Button
                      className="mt-2"
                      size="sm"
                      variant="outline"
                      disabled={setAssumption.isPending}
                      onClick={() => setAssumption.mutate({ key: 'hope_loan_rate', value_type: 'rate', value_numeric: suggested.toDecimalPlaces(8).toNumber(), notes: 'Balance-weighted 12-month implied APR' })}
                    >
                      Use the ledger rate
                    </Button>
                  )}
                  <ErrorNote error={setAssumption.error} />
                  <p className="mt-2 text-xs text-slate-500">The workbook averaged loan 1&apos;s 12 months with an empty cell for loan 2; this weights both loans by balance.</p>
                </Card>

                <Card>
                  <h2 className="mb-3 text-base font-semibold">How the plan works</h2>
                  <ul className="flex flex-col gap-2 text-sm text-slate-700">
                    <li>
                      Hope pays <strong><Money value={monthlyPayment} /></strong> a month, shared across the two loans by balance, plus a <strong><Money value={annualLump} /></strong> lump each May
                      {scenario === 'debt_paydown' ? ', and planned asset sales go to the loan' : ''}.
                    </li>
                    <li>
                      Vanessa pays <Money value={numAssumption(a, 'vanessa_loan_monthly_payment')} /> a month from a start date you decide, whatever Hope is doing.{' '}
                      {vanessaStartMonth ? `Her payments begin in ${scheduleMonthLabel(start, vanessaStartMonth)}.` : 'No start date is set yet, so none are assumed and her interest is added to her balance.'}{' '}
                      <Link className="underline" to="/settings">
                        Set the start date in Settings
                      </Link>
                      .
                    </li>
                    <li>
                      Schedules start in {start}, so the first May lump falls in month {firstLumpMonth}. Interest accrues daily on a 30.4-day month.
                    </li>
                    <li>
                      Change the payments, lump or rate in Settings, or try changes without saving them on the <button className="underline" onClick={() => setTab('whatif')}>What-if</button> tab.
                    </li>
                  </ul>
                </Card>
              </div>


              <Card className="overflow-x-auto">
                <h2 className="mb-3 text-base font-semibold">Clearing Hope&apos;s loans in {numAssumption(a, 'loan_payoff_target_months').toString()} months</h2>
                <table className="w-full min-w-[40rem] text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-slate-600">
                      <th className="py-1">Option</th>
                      <th className="py-1 text-right">Monthly</th>
                      <th className="py-1 text-right">Yearly lump</th>
                      <th className="py-1 text-right">Interest</th>
                      <th className="py-1 text-right">Total paid</th>
                      <th className="py-1 text-right">Saves vs now</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(
                      [
                        ['A. Monthly only', scenarios.a],
                        ['B. Keep a £5,000 lump', scenarios.b],
                        ['C. Keep current monthly, solve the lump', scenarios.c],
                        ['D. £10,000 lump', scenarios.d],
                        ['E. £15,000 lump', scenarios.e],
                      ] as const
                    ).map(([name, sc]) => (
                      <tr key={name} className="border-t border-slate-100">
                        <td className="py-1.5">{name}</td>
                        <td className="py-1.5 text-right"><Money value={sc.monthly} /></td>
                        <td className="py-1.5 text-right"><Money value={sc.lump} /></td>
                        <td className="py-1.5 text-right"><Money value={sc.totalInterest} /></td>
                        <td className="py-1.5 text-right"><Money value={sc.totalPaid} /></td>
                        <td className="py-1.5 text-right"><Money value={hope.totalInterest.minus(sc.totalInterest)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-3 text-sm text-slate-700">
                  Hitting the target with monthly payments only needs about <strong><Money value={scenarios.extraCash.requiredOutlay} /></strong> a year, which is{' '}
                  <strong><Money value={scenarios.extraCash.extraPerYear} /></strong> (<Money value={scenarios.extraCash.extraPerMonth} /> a month) more than today&apos;s <Money value={scenarios.extraCash.currentOutlay} />.
                </p>
              </Card>
              <LoanNumbers loans={tableLoans} />
            </>
          )}
          {tab === 'ledger' && <LoanLedger loans={tableLoans} txns={allTxns} />}
          {tab === 'monthly' && <LoanMonthly loans={tableLoans} txns={allTxns} />}
          {tab === 'schedule' && <LoanSchedule hope={hope} vanessa={vanessa} start={start} vanessaStartMonth={vanessaStartMonth} loans={tableLoans} lumps={{
            overrides: lumpOverrides,
            annualLump: annualLump.toNumber(),
            saving: setAssumption.isPending,
            error: setAssumption.error,
            onSet: (month, amount) => {
              const next = { ...lumpOverrides }
              if (amount === null) delete next[month]
              else next[month] = amount
              setAssumption.mutate({ key: 'hope_lump_overrides', value_type: 'text', value_text: JSON.stringify(next), notes: 'Lump sums set for particular months' })
            },
          }} />}
          {tab === 'whatif' && <LoanWhatIf base={whatIfBase} start={start} currentMonthly={monthlyPayment.toNumber()} currentLump={annualLump.toNumber()} loanNames={[loanList[0] ? loanLabel(loanList[0]) : 'Loan 1', loanList[1] ? loanLabel(loanList[1]) : 'Loan 2']} />}
          {tab === 'upload' && upload}
        </TabPanel>
      </Tabs>
    </div>
  )
}
