import type { ReactNode } from 'react'
import { monthLabel, PayPackageEditor } from '@/components/PayPackage'
import { taxYearLabel } from '@/components/TaxYears'
import { Card } from '@/components/ui/card'
import { Money, Percent } from '@/components/ui/money'
import { Stat } from '@/components/ui/stat'
import { today } from '@/lib/data'
import { effectiveRate, type PayChange, type TaxYearPay } from '@/lib/finance'
import { cn } from '@/lib/utils'
import type Decimal from 'decimal.js'

type Rows = Parameters<typeof PayPackageEditor>[0]['rows']

/** One line of the calculation. Deductions are passed as negative amounts. */
function Line({ label, value, kind = 'detail', note }: { label: string; value: Decimal; kind?: 'detail' | 'subtotal' | 'total'; note?: ReactNode }) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-3 py-2',
        kind === 'detail' && 'text-slate-600',
        kind === 'subtotal' && 'border-t border-slate-200 font-semibold',
        kind === 'total' && 'border-t-2 border-slate-800 text-base font-semibold',
      )}
    >
      <dt className="min-w-0">
        {label}
        {note && <span className="block text-xs font-normal text-slate-500">{note}</span>}
      </dt>
      <dd className="tabular-nums">
        <Money value={value} />
      </dd>
    </div>
  )
}

/** One person's UK tax year, top to bottom: the key figures, what they are paid, how take-home follows, and each month. */
export function PersonPay({ person, year, pay, rows, changes }: { person: 'Hope' | 'Vanessa'; year: number; pay: TaxYearPay; rows: Rows; changes: PayChange[] }) {
  const { result, gross, months } = pay
  const thisMonth = today().slice(0, 7)
  // This month if it falls in the year shown; otherwise the year's first month.
  const month = months.find((m) => m.month === thisMonth) ?? months[0]!
  const sacrificed = gross.minus(result.taxablePay)
  const tax = result.incomeTax

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Take-home" value={<Money value={result.netAnnual} />} sub={`Tax year ${taxYearLabel(year)}`} />
        <Stat label={monthLabel(month.month)} value={<Money value={month.netSalary.plus(month.netBonus)} />} sub={month.netBonus.isZero() ? 'Take-home that month' : 'Take-home, with bonus'} />
        <Stat label="Tax and NI" value={<Money value={result.totalTaxAndNi} />} sub={<>On <Money value={gross} /> gross</>} />
        <Stat label="Effective rate" value={<Percent value={effectiveRate(result.totalTaxAndNi, gross)} />} sub="Tax and NI over gross pay" />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <PayPackageEditor person={person} rows={rows} changes={changes} />
        </Card>
        <Card>
          <h2 className="text-base font-semibold">Calculation</h2>
          <p className="mb-3 text-xs text-slate-500">Gross to take-home for {taxYearLabel(year)}</p>
          <dl className="text-sm">
            <Line label="Gross pay" value={gross} />
            {!sacrificed.isZero() && <Line label="Salary and bonus sacrifice" value={sacrificed.negated()} />}
            <Line label="Taxable pay" value={result.taxablePay} kind="subtotal" note={<>Personal allowance after taper: <Money value={result.adjustedPersonalAllowance} /></>} />
            <Line label="Income tax, basic rate" value={tax.basic.negated()} />
            <Line label="Income tax, higher rate" value={tax.higher.negated()} />
            <Line label="Income tax, additional rate" value={tax.additional.negated()} />
            <Line label="National Insurance" value={result.ni.total.negated()} />
            <Line label="Take-home" value={result.netAnnual} kind="total" />
            <Line label="From salary" value={result.netSalary} />
            <Line
              label="From bonus"
              value={result.netBonus}
              note={
                result.netBonus.isZero() ? undefined : (
                  <>
                    After <Money value={result.bonusTaxAndNi} /> tax and NI (<Percent value={result.impliedBonusRate} />)
                  </>
                )
              }
            />
          </dl>
        </Card>
      </div>

      <Card>
        <details className="text-sm">
          <summary className="cursor-pointer text-base font-semibold">Month by month</summary>
          <table className="mt-3 w-full tabular-nums" aria-label={`${person} take-home by month`}>
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-1 font-medium">Month</th>
                <th className="py-1 text-right font-medium">Salary</th>
                <th className="py-1 text-right font-medium">Bonus</th>
                <th className="py-1 text-right font-medium">Take-home</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className={cn('border-t border-slate-100', m.month === thisMonth && 'bg-blue-50')}>
                  <td className="py-1.5">{monthLabel(m.month)}</td>
                  <td className="py-1.5 text-right">
                    <Money value={m.netSalary} />
                  </td>
                  <td className="py-1.5 text-right">{m.netBonus.isZero() ? '—' : <Money value={m.netBonus} />}</td>
                  <td className="py-1.5 text-right font-medium">
                    <Money value={m.netSalary.plus(m.netBonus)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </Card>
    </div>
  )
}
