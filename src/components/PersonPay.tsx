import type { ReactNode } from 'react'
import { monthLabel, PayPackageEditor, SectionTitle } from '@/components/PayPackage'
import { taxYearLabel } from '@/components/TaxYears'
import { Card } from '@/components/ui/card'
import { Money, Percent } from '@/components/ui/money'
import { today } from '@/lib/data'
import { effectiveRate, type PayChange, type TaxYearPay } from '@/lib/finance'
import { cn } from '@/lib/utils'
import type Decimal from 'decimal.js'

type Rows = Parameters<typeof PayPackageEditor>[0]['rows']

function Headline({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{children}</p>
    </div>
  )
}

/** One line of the calculation. Deductions are passed as negative amounts. */
function Line({ label, value, kind = 'plain', note }: { label: string; value: Decimal; kind?: 'plain' | 'detail' | 'subtotal' | 'total'; note?: ReactNode }) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-3 py-1.5',
        kind === 'detail' && 'pl-4 text-slate-600',
        kind === 'subtotal' && 'border-t border-slate-200 font-semibold',
        kind === 'total' && 'mt-1 rounded-lg bg-blue-50 px-3 py-2.5 text-base font-semibold text-slate-900',
      )}
    >
      <dt>
        {label}
        {note && <span className="block text-xs font-normal text-slate-500">{note}</span>}
      </dt>
      <dd className="tabular-nums">
        <Money value={value} />
      </dd>
    </div>
  )
}

/** One person's pay for a UK tax year: headline figures, what they are paid, and how take-home is worked out. */
export function PersonPay({ person, year, pay, rows, changes }: { person: 'Hope' | 'Vanessa'; year: number; pay: TaxYearPay; rows: Rows; changes: PayChange[] }) {
  const { result, gross, months } = pay
  const thisMonth = today().slice(0, 7)
  // This month if it falls in the year shown; otherwise the year's first month.
  const month = months.find((m) => m.month === thisMonth) ?? months[0]!
  const sacrificed = gross.minus(result.taxablePay)
  const tax = result.incomeTax

  return (
    <Card className="flex flex-col gap-6">
      <header className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{person}</h2>
          <p className="text-right">
            <span className="block text-xs font-medium uppercase tracking-wide text-slate-500">Take-home {taxYearLabel(year)}</span>
            <span className="text-2xl font-semibold tracking-tight tabular-nums">
              <Money value={result.netAnnual} />
            </span>
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Headline label={`Take-home, ${monthLabel(month.month)}`}>
            <Money value={month.netSalary} />
          </Headline>
          <Headline label="Tax and NI">
            <Money value={result.totalTaxAndNi} />
          </Headline>
          <Headline label="Effective rate">
            <Percent value={effectiveRate(result.totalTaxAndNi, gross)} />
          </Headline>
        </div>
      </header>

      <PayPackageEditor person={person} rows={rows} changes={changes} />

      <section>
        <SectionTitle>How {taxYearLabel(year)} is worked out</SectionTitle>
        <dl className="text-sm">
          <Line label="Gross pay" value={gross} />
          {!sacrificed.isZero() && <Line label="Salary and bonus sacrifice" value={sacrificed.negated()} kind="detail" />}
          <Line label="Taxable pay" value={result.taxablePay} kind="subtotal" note={<>Personal allowance after taper: <Money value={result.adjustedPersonalAllowance} /></>} />
          <Line label="Income tax at the basic rate" value={tax.basic.negated()} kind="detail" />
          <Line label="Income tax at the higher rate" value={tax.higher.negated()} kind="detail" />
          <Line label="Income tax at the additional rate" value={tax.additional.negated()} kind="detail" />
          <Line label="National Insurance" value={result.ni.total.negated()} kind="detail" />
          <Line label="Take-home" value={result.netAnnual} kind="total" />
          <Line label="From salary" value={result.netSalary} kind="detail" />
          <Line
            label="From bonus"
            value={result.netBonus}
            kind="detail"
            note={
              result.netBonus.isZero() ? undefined : (
                <>
                  After <Money value={result.bonusTaxAndNi} /> tax and NI (<Percent value={result.impliedBonusRate} />)
                </>
              )
            }
          />
        </dl>
      </section>

      <details className="group rounded-xl border border-slate-200 text-sm">
        <summary className="cursor-pointer px-3 py-2.5 font-medium">Take-home month by month</summary>
        <div className="px-3 pb-2">
          <table className="w-full tabular-nums" aria-label={`${person} take-home by month`}>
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
        </div>
      </details>
    </Card>
  )
}
