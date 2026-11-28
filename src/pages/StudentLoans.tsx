import { useState, type ChangeEvent } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import {
  today,
  useAccounts,
  useAssumptionRows,
  useImportLoanTransactions,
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
  numAssumption,
  payoffScenarios,
  rollForwardLoan,
  scheduleMonthLabel,
  loanPlan,
  valueAccounts,
} from '@/lib/finance'
import { parseLoanCsv, type LoanCsvResult } from '@/lib/loan-csv'
import { formatGBP, formatMoney, money } from '@/lib/money'

const pct = (d: { times: (n: number) => { toFixed: (n: number) => string } } | null) => (d ? `${d.times(100).toFixed(3)}%` : '—')

function CsvImport({ loans }: { loans: { id: string; name: string }[] }) {
  const [result, setResult] = useState<LoanCsvResult | null>(null)
  const [fileName, setFileName] = useState('')
  const importRows = useImportLoanTransactions()

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    importRows.reset()
    setResult(parseLoanCsv(await file.text(), loans))
  }

  return (
    <Card>
      <h2 className="mb-1 font-semibold">Import loan transactions (CSV)</h2>
      <p className="mb-3 text-sm text-slate-600">
        Columns: Date, LoanID, Description, Principal, Interest, Fees (Total optional), the same layout as the workbook&apos;s Loan Transactions tab. Dates as YYYY-MM-DD or DD/MM/YYYY.
        Repayments are negative principal. Rows already stored are skipped, so overlapping exports are safe.
      </p>
      <input type="file" accept=".csv,text/csv" aria-label="Loan transactions CSV file" onChange={onFile} className="text-sm" />
      {result && (
        <div className="mt-3 text-sm" role="status">
          <p>
            <strong>{fileName}</strong>: {result.rows.length} valid row{result.rows.length === 1 ? '' : 's'}, {result.errors.length} problem{result.errors.length === 1 ? '' : 's'}.
          </p>
          {result.errors.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-red-800">
              {result.errors.slice(0, 10).map((m) => (
                <li key={m}>{m}</li>
              ))}
              {result.errors.length > 10 && <li>…and {result.errors.length - 10} more</li>}
            </ul>
          )}
          <Button className="mt-3" disabled={result.rows.length === 0 || importRows.isPending} onClick={() => importRows.mutate(result.rows)}>
            Import {result.rows.length} row{result.rows.length === 1 ? '' : 's'}
          </Button>
          {importRows.isSuccess && <p className="mt-2 text-green-800">Imported. Balances and rates below now include these rows.</p>}
          <ErrorNote error={importRows.error} />
        </div>
      )}
    </Card>
  )
}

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

  // The schedules (shared with the wealth model)
  const [l1, l2] = perLoan
  if (!l1 || !l2) throw new Error('Expected two UAS loans')
  const vAccount = valueAccounts(accounts, snapshots, rates).find((v) => v.account.name === 'Vanessa Student Loan')
  const plan = loanPlan({
    hopeLoan1Gbp: l1.balanceGbp,
    hopeLoan2Gbp: l2.balanceGbp,
    vanessaGbp: vAccount?.gbp ?? null,
    assumptions: a,
    sales,
    today: today(),
  })
  const { start, firstLumpMonth, scenario, monthlyPayment, annualLump, hope, vanessa } = plan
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
  return { a, asOf, perLoan, l1, l2, suggested, modelRate, start, firstLumpMonth, scenario, monthlyPayment, annualLump, hope, hopeTotalGbp, vanessa, vanessaClearedAt, scenarios, chart }
}

export function StudentLoans() {
  const loans = useLoans()
  const txns = useLoanTransactions()
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const { rates, isLoading: ratesLoading, error: ratesError } = useRates()
  const assumptionRows = useAssumptionRows()
  const sales = usePlannedSales()
  const setAssumption = useSetAssumption()

  const error = loans.error ?? txns.error ?? accounts.error ?? snapshots.error ?? ratesError ?? assumptionRows.error ?? sales.error
  if (loans.isLoading || txns.isLoading || accounts.isLoading || snapshots.isLoading || ratesLoading || assumptionRows.isLoading || sales.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const loanList = loans.data ?? []
  const allTxns = txns.data ?? []
  if (loanList.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Student loans</h1>
        <Card>No loans yet. Import the workbook (README) to bring in the UAS loans and their transactions.</Card>
      </div>
    )
  }

  const csv = <CsvImport loans={loanList.map((l) => ({ id: l.id, name: l.name }))} />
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
  if (!view) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-semibold">Student loans</h1>
        <ErrorNote error={failure} />
        {csv}
      </div>
    )
  }
  const { a, asOf, perLoan, l1, l2, suggested, modelRate, start, firstLumpMonth, scenario, monthlyPayment, annualLump, hope, hopeTotalGbp, vanessa, vanessaClearedAt, scenarios, chart } = view

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Student loans</h1>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ['Hope: UAS balance', `${formatMoney(l1.balanceUsd.plus(l2.balanceUsd), 'USD')} (${formatGBP(hopeTotalGbp)})`],
          ['Hope: cleared', `${scheduleMonthLabel(start, hope.monthsToPayoff)} (${hope.monthsToPayoff} months)`],
          ['Hope: interest to clear', formatGBP(hope.totalInterest)],
          ['Vanessa: cleared', vanessa ? (vanessaClearedAt > 0 ? scheduleMonthLabel(start, vanessaClearedAt) : 'not within 20 years') : 'no balance'],
        ].map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-sm text-slate-600">{label}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <h2 className="mb-2 font-semibold">Interest rate</h2>
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="py-1">Loan</th>
              <th className="py-1 text-right">Balance (USD)</th>
              <th className="py-1 text-right">12-month implied APR</th>
            </tr>
          </thead>
          <tbody>
            {perLoan.map((p) => (
              <tr key={p.loan.id} className="border-t border-slate-100">
                <td className="py-1">{p.loan.name}</td>
                <td className="py-1 text-right">{formatMoney(p.balanceUsd, 'USD')}</td>
                <td className="py-1 text-right">{pct(p.apr)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm">
          Balance-weighted rate from the ledger: <strong>{pct(suggested)}</strong>. Rate the model uses: <strong>{pct(modelRate)}</strong>.
          {suggested && suggested.minus(modelRate).abs().gt(0.00001) && (
            <Button
              className="ml-3"
              size="sm"
              variant="outline"
              disabled={setAssumption.isPending}
              onClick={() => setAssumption.mutate({ key: 'hope_loan_rate', value_type: 'rate', value_numeric: suggested.toDecimalPlaces(8).toNumber(), notes: 'Balance-weighted 12-month implied APR' })}
            >
              Use the ledger rate
            </Button>
          )}
        </p>
        <ErrorNote error={setAssumption.error} />
        <p className="mt-1 text-xs text-slate-500">
          The workbook averaged loan 1&apos;s 12 months with an empty cell for loan 2; this weights both loans by balance. As of {asOf || 'no transactions'}. Schedules start in {start}; the
          May lump falls in schedule month {firstLumpMonth}.
        </p>
      </Card>

      <Card>
        <h2 className="mb-2 font-semibold">Balance over time</h2>
        <div className="h-64" role="img" aria-label="Line chart of Hope's and Vanessa's student loan balances by month">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chart} margin={{ left: 8, right: 8 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} minTickGap={32} />
              <YAxis tickFormatter={(v: number) => `£${Math.round(v / 1000)}k`} width={56} />
              <Tooltip formatter={(v) => formatGBP(Number(v))} />
              <Legend />
              <Line type="monotone" dataKey="Hope" stroke="#0f172a" dot={false} />
              <Line type="monotone" dataKey="Vanessa" stroke="#b45309" dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          Hope pays {formatGBP(monthlyPayment)} a month plus a {formatGBP(annualLump)} lump each May{scenario === 'debt_paydown' ? ', and planned asset sales go to the loan' : ''}. Vanessa starts paying
          only once Hope&apos;s loan is cleared; until then her interest is added to her balance.
        </p>
      </Card>

      <Card className="overflow-x-auto">
        <h2 className="mb-2 font-semibold">Clear Hope&apos;s loan in {scenarios.a ? numAssumption(a, 'loan_payoff_target_months').toString() : ''} months</h2>
        <table className="w-full min-w-[40rem] text-sm tabular-nums">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="py-1">Scenario</th>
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
                <td className="py-1">{name}</td>
                <td className="py-1 text-right">{formatGBP(sc.monthly)}</td>
                <td className="py-1 text-right">{formatGBP(sc.lump)}</td>
                <td className="py-1 text-right">{formatGBP(sc.totalInterest)}</td>
                <td className="py-1 text-right">{formatGBP(sc.totalPaid)}</td>
                <td className="py-1 text-right">{formatGBP(hope.totalInterest.minus(sc.totalInterest))}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-sm">
          Hitting the target with monthly payments only needs about <strong>{formatGBP(scenarios.extraCash.requiredOutlay)}</strong> a year, which is{' '}
          <strong>{formatGBP(scenarios.extraCash.extraPerYear)}</strong> ({formatGBP(scenarios.extraCash.extraPerMonth)} a month) more than today&apos;s {formatGBP(scenarios.extraCash.currentOutlay)}.
        </p>
      </Card>

      {csv}
    </div>
  )
}
