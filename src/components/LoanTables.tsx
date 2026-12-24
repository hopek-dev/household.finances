import { useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { rollForwardLoan, scheduleMonthLabel, type HopeLoanResult, type VanessaLoanResult } from '@/lib/finance'
import { money } from '@/lib/money'
import { Money } from '@/components/ui/money'
import { EditableNumber } from '@/components/ui/editable'
import { loanLabel } from '@/lib/loan-statement'

/** "Loan 1 (…2374)": compact enough for a column heading. */
const shortLoan = (l: { name: string; loan_number?: string | null }) => `${l.name.replace(/^UAS /, '')}${l.loan_number ? ` (…${l.loan_number.slice(-4)})` : ''}`

export interface TableLoan {
  id: string
  name: string
  loan_number?: string | null
  currency: string
  open_date: string
  opening_balance: number
}
export interface TableTxn {
  loan_id: string
  date: string
  description: string
  principal: number
  interest: number
  fees: number
}

const ALL = 'all'
const PAGE = 50

const fmt = (v: number | { toString(): string }, ccy: string) => <Money value={v.toString()} currency={ccy} />
const num = 'py-1 text-right tabular-nums'

/** Every ledger line with the loan's running balance, newest first, filterable and downloadable. */
function Ledger({ loans, txns }: { loans: TableLoan[]; txns: TableTxn[] }) {
  const [loanId, setLoanId] = useState(ALL)
  const [year, setYear] = useState('')
  const [text, setText] = useState('')
  const [page, setPage] = useState(0)
  const ccy = loans[0]?.currency.trim() ?? 'USD'

  // Running balance per loan in date order (same-day lines keep the order they were stored in).
  const all = useMemo(() => {
    const running = new Map(loans.map((l) => [l.id, money(l.opening_balance)]))
    return [...txns]
      .map((t, i) => ({ t, i }))
      .sort((a, b) => (a.t.date < b.t.date ? -1 : a.t.date > b.t.date ? 1 : a.i - b.i))
      .map(({ t }) => {
        const bal = (running.get(t.loan_id) ?? money(0)).plus(t.principal).plus(t.interest).plus(t.fees)
        running.set(t.loan_id, bal)
        return { ...t, total: money(t.principal).plus(t.interest).plus(t.fees), balance: bal }
      })
  }, [loans, txns])

  const years = [...new Set(all.map((r) => r.date.slice(0, 4)))].sort().reverse()
  const rows = all
    .filter((r) => (loanId === ALL || r.loan_id === loanId) && (year === '' || r.date.startsWith(year)) && (text.trim() === '' || r.description.toLowerCase().includes(text.trim().toLowerCase())))
    .reverse()
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const shown = rows.slice(page * PAGE, page * PAGE + PAGE)
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a.plus(f(r)), money(0))
  const name = (id: string) => { const l = loans.find((x) => x.id === id); return l ? loanLabel(l) : '' }

  const download = () => {
    const header = 'Date,Loan,Description,Principal,Interest,Fees,Total,Balance'
    const body = rows
      .slice()
      .reverse()
      .map((r) => [r.date, name(r.loan_id), `"${r.description.replaceAll('"', '""')}"`, r.principal, r.interest, r.fees, r.total.toFixed(2), r.balance.toFixed(2)].join(','))
    const url = URL.createObjectURL(new Blob([[header, ...body].join('\n')], { type: 'text/csv' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'loan-ledger.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3 text-sm">
        <label className="flex flex-col gap-1">
          <span className="font-medium text-slate-700">Loan</span>
          <Select aria-label="Ledger loan" className="w-44" value={loanId} onChange={(e) => { setLoanId(e.target.value); setPage(0) }}>
            <option value={ALL}>Both loans</option>
            {loans.map((l) => (
              <option key={l.id} value={l.id}>
                {loanLabel(l)}
              </option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium text-slate-700">Year</span>
          <Select aria-label="Ledger year" className="w-28" value={year} onChange={(e) => { setYear(e.target.value); setPage(0) }}>
            <option value="">All</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </Select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium text-slate-700">Description contains</span>
          <Input aria-label="Ledger search" className="w-56" value={text} placeholder="e.g. Payment" onChange={(e) => { setText(e.target.value); setPage(0) }} />
        </label>
        <Button variant="outline" onClick={download} disabled={rows.length === 0}>
          Download CSV
        </Button>
      </div>

      <p className="mb-2 text-sm text-slate-600" role="status">
        {rows.length} line{rows.length === 1 ? '' : 's'}. Principal {fmt(sum((r) => r.principal), ccy)}, interest {fmt(sum((r) => r.interest), ccy)}, fees {fmt(sum((r) => r.fees), ccy)}; net {fmt(sum((r) => r.total.toNumber()), ccy)}.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="py-1">Date</th>
              {loanId === ALL && <th className="py-1">Loan</th>}
              <th className="py-1">Description</th>
              <th className="py-1 text-right">Interest charged</th>
              <th className="py-1 text-right">Interest paid</th>
              <th className="py-1 text-right">Principal paid</th>
              <th className="py-1 text-right">Fees</th>
              <th className="py-1 text-right">Total</th>
              <th className="py-1 text-right">Balance after</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={`${r.loan_id}-${r.date}-${i}-${page}`} className="border-t border-slate-100">
                <td className="py-1">{r.date}</td>
                {loanId === ALL && <td className="py-1">{name(r.loan_id)}</td>}
                <td className="py-1">{r.description}</td>
                <td className={num}>{r.principal === 0 ? '' : fmt(r.principal, ccy)}</td>
                <td className={num}>{r.interest === 0 ? '' : fmt(r.interest, ccy)}</td>
                <td className={num}>{r.fees === 0 ? '' : fmt(r.fees, ccy)}</td>
                <td className={num}>{fmt(r.total, ccy)}</td>
                <td className={num}>{fmt(r.balance, ccy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center gap-3 text-sm">
        <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>
          Newer
        </Button>
        <span>
          Page {page + 1} of {pages}
        </span>
        <Button size="sm" variant="outline" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
          Older
        </Button>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Balance after is the loan&apos;s running balance (opening balance plus every line to that point). With both loans shown each line carries its own loan&apos;s balance. Lines on the same day
        appear in the order stored.
      </p>
    </>
  )
}

/** Month-by-month roll-forward like the workbook's Loan Actuals tab. */
function Monthly({ loans, txns }: { loans: TableLoan[]; txns: TableTxn[] }) {
  const [loanId, setLoanId] = useState(ALL)
  const ccy = loans[0]?.currency.trim() ?? 'USD'
  const asOf = txns.reduce((m, t) => (t.date > m ? t.date : m), '')

  const perLoan = useMemo(
    () => loans.map((l) => ({ l, months: rollForwardLoan(txns.filter((t) => t.loan_id === l.id).map((t) => ({ ...t, loanId: l.id })), l.id, l.open_date, asOf || l.open_date, l.opening_balance) })),
    [loans, txns, asOf],
  )
  const rows = useMemo(() => {
    if (loanId !== ALL) return (perLoan.find((p) => p.l.id === loanId)?.months ?? []).map((m) => ({ ...m, apr: m.impliedApr }))
    const by = new Map<string, { monthEnd: string; opening: ReturnType<typeof money>; principal: ReturnType<typeof money>; interest: ReturnType<typeof money>; interestCharged: ReturnType<typeof money>; interestPaid: ReturnType<typeof money>; fees: ReturnType<typeof money>; closing: ReturnType<typeof money> }>()
    for (const { months } of perLoan) {
      for (const m of months) {
        const cur = by.get(m.monthEnd) ?? { monthEnd: m.monthEnd, opening: money(0), principal: money(0), interest: money(0), interestCharged: money(0), interestPaid: money(0), fees: money(0), closing: money(0) }
        by.set(m.monthEnd, { ...cur, opening: cur.opening.plus(m.opening), principal: cur.principal.plus(m.principal), interest: cur.interest.plus(m.interest), interestCharged: cur.interestCharged.plus(m.interestCharged), interestPaid: cur.interestPaid.plus(m.interestPaid), fees: cur.fees.plus(m.fees), closing: cur.closing.plus(m.closing) })
      }
    }
    return [...by.values()].sort((a, b) => (a.monthEnd < b.monthEnd ? -1 : 1)).map((m) => ({ ...m, apr: null }))
  }, [loanId, perLoan])
  const view = [...rows].reverse()

  return (
    <>
      <label className="mb-3 flex w-44 flex-col gap-1 text-sm">
        <span className="font-medium text-slate-700">Loan</span>
        <Select aria-label="Monthly loan" value={loanId} onChange={(e) => setLoanId(e.target.value)}>
          <option value={ALL}>Both loans</option>
          {loans.map((l) => (
            <option key={l.id} value={l.id}>
              {loanLabel(l)}
            </option>
          ))}
        </Select>
      </label>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[48rem] text-sm">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="py-1">Month end</th>
              <th className="py-1 text-right">Opening</th>
              <th className="py-1 text-right">Interest charged</th>
              <th className="py-1 text-right">Interest paid</th>
              <th className="py-1 text-right">Principal paid</th>
              <th className="py-1 text-right">Fees</th>
              <th className="py-1 text-right">Closing</th>
              <th className="py-1 text-right">Implied APR</th>
            </tr>
          </thead>
          <tbody>
            {view.map((m) => (
              <tr key={m.monthEnd} className="border-t border-slate-100">
                <td className="py-1">{m.monthEnd.slice(0, 7)}</td>
                <td className={num}>{fmt(m.opening, ccy)}</td>
                <td className={num}>{m.interestCharged.isZero() ? '' : fmt(m.interestCharged, ccy)}</td>
                <td className={num}>{m.interestPaid.isZero() ? '' : fmt(m.interestPaid.negated(), ccy)}</td>
                <td className={num}>{m.principal.isZero() ? '' : fmt(m.principal, ccy)}</td>
                <td className={num}>{m.fees.isZero() ? '' : fmt(m.fees, ccy)}</td>
                <td className={num}>{fmt(m.closing, ccy)}</td>
                <td className={num}>{m.apr ? `${m.apr.times(100).toFixed(2)}%` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-500">
        Opening plus interest charged, less interest paid and principal paid, plus fees, gives closing. Interest charged includes the latest "accrued, not yet posted" line, which is replaced as the servicer posts the real interest. Implied APR is that month&apos;s interest accrual (including reversals) over the opening balance, times 12, shown per loan. Interest that
        is capitalised moves between interest and principal, so it nets to zero in the closing balance.
      </p>
    </>
  )
}

/** One month's lump sum, editable; months set by hand are marked and can be reset. */
function LumpCell({ month, amount, lumps }: { month: string; amount: number; lumps: LumpEditing }) {
  const edited = month in lumps.overrides
  return (
    <span className="flex items-center gap-1">
      <EditableNumber label={`Lump sum in ${month}`} value={amount} className="w-24" disabled={lumps.saving} onSave={(v) => lumps.onSet(month, Math.max(0, v))} />
      {edited && (
        <Button size="sm" variant="ghost" disabled={lumps.saving} aria-label={`Reset the lump sum in ${month}`} onClick={() => lumps.onSet(month, null)}>
          Reset
        </Button>
      )}
    </span>
  )
}

/** The projected repayment schedule from the model: Hope's two loans together, and Vanessa's. */
export interface LumpEditing {
  /** Months (YYYY-MM) whose lump sum has been set by hand. */
  overrides: Record<string, number>
  /** The usual May lump. */
  annualLump: number
  /** `null` puts the month back to the usual amount. */
  onSet: (month: string, amount: number | null) => void
  saving: boolean
  error: unknown
}

interface ProjectionProps {
  hope: HopeLoanResult
  vanessa: VanessaLoanResult | null
  start: string
  vanessaStartMonth: number | null
  loans: TableLoan[]
  lumps: LumpEditing
}

function Projection({ hope, vanessa, start, vanessaStartMonth, loans, lumps }: ProjectionProps) {
  const [who, setWho] = useState<'hope' | 'vanessa'>('hope')
  const [all, setAll] = useState(false)
  const [lumpOnly, setLumpOnly] = useState(false)
  const payoffRows = hope.months.slice(0, hope.monthsToPayoff)
  const hasLump = (m: (typeof payoffRows)[number]) => m.lump.gt(0) || scheduleMonthLabel(start, m.month) in lumps.overrides
  const hopeRows = lumpOnly ? payoffRows.filter(hasLump) : payoffRows
  const vanessaEnd = vanessa ? Math.max(1, vanessa.months.findIndex((m) => m.closing.isZero()) + 1 || vanessa.months.length) : 0
  const vanessaRows = vanessa ? vanessa.months.slice(0, vanessaEnd) : []
  const total = who === 'hope' ? hopeRows.length : vanessaRows.length
  const monthsToClear = who === 'hope' ? payoffRows.length : vanessaRows.length
  const limit = all ? total : Math.min(24, total)

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <Select aria-label="Projection for" className="w-44" value={who} onChange={(e) => setWho(e.target.value as 'hope' | 'vanessa')}>
          <option value="hope">Hope (both UAS loans)</option>
          <option value="vanessa" disabled={!vanessa}>
            Vanessa
          </option>
        </Select>
        <span className="text-slate-600">
          {who === 'vanessa' && !vanessaStartMonth ? `No payments assumed yet; showing ${total} months of interest adding to her balance, starting ${start}.` : `${monthsToClear} months to clear, starting ${start}.`}
        </span>
        {who === 'hope' && (
          <label className="flex items-center gap-1">
            <input type="checkbox" checked={lumpOnly} onChange={(e) => setLumpOnly(e.target.checked)} />
            Only months with a lump sum
          </label>
        )}
      </div>
      <div className="overflow-x-auto">
        {who === 'hope' ? (
          <table className="w-full min-w-[48rem] text-sm">
            <thead>
              <tr className="text-left text-slate-600">
                <th className="py-1">#</th>
                <th className="py-1">Month</th>
                <th className="py-1 pl-3">Lump sum (£)</th>
                <th className="py-1 text-right">Payment</th>
                <th className="py-1 text-right">Interest</th>
                <th className="py-1 text-right">Principal</th>
                <th className="py-1 text-right">{loans[0] ? shortLoan(loans[0]) : 'Loan 1'} balance</th>
                <th className="py-1 text-right">{loans[1] ? shortLoan(loans[1]) : 'Loan 2'} balance</th>
                <th className="py-1 text-right">Total balance</th>
              </tr>
            </thead>
            <tbody>
              {hopeRows.slice(0, limit).map((m) => (
                <tr key={m.month} className="border-t border-slate-100">
                  <td className="py-1">{m.month}</td>
                  <td className="py-1">{scheduleMonthLabel(start, m.month)}</td>
                  <td className="py-1 pl-3">
                    <LumpCell month={scheduleMonthLabel(start, m.month)} amount={m.lump.toNumber()} lumps={lumps} />
                  </td>
                  <td className={num}><Money value={m.payment} /></td>
                  <td className={num}><Money value={m.interest} /></td>
                  <td className={num}><Money value={m.principal} /></td>
                  <td className={num}><Money value={m.loan1Closing} /></td>
                  <td className={num}><Money value={m.loan2Closing} /></td>
                  <td className={num}><Money value={m.closing} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="text-left text-slate-600">
                <th className="py-1">#</th>
                <th className="py-1">Month</th>
                <th className="py-1 text-right">Interest</th>
                <th className="py-1 text-right">Principal repaid</th>
                <th className="py-1 text-right">Balance</th>
              </tr>
            </thead>
            <tbody>
              {vanessaRows.slice(0, limit).map((m, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-1">{i + 1}</td>
                  <td className="py-1">{scheduleMonthLabel(start, i + 1)}</td>
                  <td className={num}><Money value={m.interest} /></td>
                  <td className={num}><Money value={m.principal} /></td>
                  <td className={num}><Money value={m.closing} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {who === 'hope' && (
        <>
          <ErrorNote error={lumps.error} />
          <p className="mt-3 text-sm text-slate-600">
            Type an amount in any month&apos;s lump sum and save it: 0 skips that month&apos;s lump, and Reset puts the usual <Money value={lumps.annualLump} /> May lump (or none) back. Changes are saved and feed
            the overview, the what-if tab and the wealth model.
          </p>
        </>
      )}
      {total > 24 && (
        <Button className="mt-3" size="sm" variant="outline" onClick={() => setAll(!all)}>
          {all ? 'Show the first 24 months' : `Show all ${total} months`}
        </Button>
      )}
      <p className="mt-2 text-xs text-slate-500">
        In pounds, from the model (rate, payments and lump sums in Settings). {who === 'vanessa' ? (vanessaStartMonth ? `Vanessa's payments begin in ${scheduleMonthLabel(start, vanessaStartMonth)}, a date you set, whatever Hope is doing. Before then a negative principal means her interest is being added to her balance.` : 'No start date is set for Vanessa yet, so no payments are assumed and her interest is added to her balance (a negative principal). Set one in Settings.') : 'Hope’s two loans share the monthly payment pro rata and the May lump falls in the months shown.'}
      </p>
    </>
  )
}

const panel = (title: string, children: ReactNode) => (
  <Card>
    <h2 className="mb-3 text-base font-semibold">{title}</h2>
    {children}
  </Card>
)

export const LoanLedger = ({ loans, txns }: { loans: TableLoan[]; txns: TableTxn[] }) => panel('Ledger', <Ledger loans={loans} txns={txns} />)
export const LoanMonthly = ({ loans, txns }: { loans: TableLoan[]; txns: TableTxn[] }) => panel('Monthly summary', <Monthly loans={loans} txns={txns} />)
export const LoanSchedule = (props: ProjectionProps) => panel('Repayment schedule', <Projection {...props} />)
