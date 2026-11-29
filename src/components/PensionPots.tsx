import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import Decimal from 'decimal.js'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { Money, Percent } from '@/components/ui/money'
import { money } from '@/lib/money'

export interface PotRow {
  id: string
  owner: 'Hope' | 'Vanessa'
  name: string
  provider: string | null
  value: Decimal
  yourMonthly: number
  /** What the employer pays a month, however it is set. */
  employer: Decimal
  /** Set when the employer figure is a share of base salary. */
  employerPct: number | null
  employerMonthly: number
  years: number
  projected: Decimal
}

export interface PotChange {
  id: string
  your_monthly?: number
  employer_monthly?: number
  employer_pct_of_base?: number
  years_to_retirement?: number
}

const sum = (rows: PotRow[], of: (r: PotRow) => Decimal | number) => rows.reduce((a, r) => a.plus(of(r)), money(0))
const num = 'py-3 pl-3 text-right align-top tabular-nums whitespace-nowrap'
const head = 'pb-2 pl-3 text-right font-medium'
const sub = 'block text-xs font-normal text-slate-500'

function Totals({ label, rows, strong = false }: { label: string; rows: PotRow[]; strong?: boolean }) {
  const your = sum(rows, (r) => r.yourMonthly)
  const employer = sum(rows, (r) => r.employer)
  return (
    <tr className={strong ? 'border-t-2 border-slate-800 text-base font-semibold' : 'border-t border-slate-200 font-semibold'}>
      <td data-title className="py-3 pr-2">
        {label}
      </td>
      <td className={num}>
        <Money value={sum(rows, (r) => r.value)} />
      </td>
      <td className={num}>
        <Money value={your} />
      </td>
      <td className={num}>
        <Money value={employer} />
      </td>
      <td className={num}>
        <Money value={your.plus(employer)} />
      </td>
      <td className={num} />
      <td className={num}>
        <Money value={sum(rows, (r) => r.projected)} />
      </td>
    </tr>
  )
}

/** Every pot, grouped by owner with subtotals. Figures read as text until Edit is pressed. */
export function PensionPots({ rows, onChange }: { rows: PotRow[]; onChange: (change: PotChange) => void }) {
  const [editing, setEditing] = useState(false)
  const owners = (['Hope', 'Vanessa'] as const).filter((o) => rows.some((r) => r.owner === o))

  const input = (label: string, value: number, save: (v: number) => void, opts: { percent?: boolean; width?: string } = {}) => (
    <EditableNumber label={label} value={value} percent={opts.percent ?? false} className={`${opts.width ?? 'w-20'} text-right`} onSave={(v) => v >= 0 && save(v)} />
  )

  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Pots and contributions</h2>
          <p className="text-xs text-slate-500">Contributions are monthly. Projected is the value at retirement.</p>
        </div>
        <Button variant="outline" aria-pressed={editing} onClick={() => setEditing(!editing)}>
          {editing ? 'Done' : 'Edit'}
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-slate-500">No pensions yet. Use Add pension above.</p>
      ) : (
        <table className="w-full text-sm" aria-label="Pension pots">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="pb-2 text-left font-medium">Pot</th>
              <th className={head}>Value today</th>
              <th className={head}>You</th>
              <th className={head}>Employer</th>
              <th className={head}>Total a month</th>
              <th className={head}>Years left</th>
              <th className={head}>Projected</th>
            </tr>
          </thead>
          <tbody>
            {owners.map((owner) => {
              const mine = rows.filter((r) => r.owner === owner)
              return (
                <Fragment key={owner}>
                  <tr data-group>
                    <td colSpan={7} className="pt-5 pb-1 text-xs font-semibold uppercase tracking-wide text-blue-700">
                      {owner}
                    </td>
                  </tr>
                  {mine.map((r) => (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td data-title className="py-3 pr-2 align-top">
                        <span className="font-medium">{r.name}</span>
                        {r.provider && <span className={sub}>{r.provider}</span>}
                      </td>
                      <td className={num}>
                        <Money value={r.value} />
                      </td>
                      <td className={num}>{editing ? input(`${r.name} your monthly contribution`, r.yourMonthly, (v) => onChange({ id: r.id, your_monthly: v })) : <Money value={r.yourMonthly} />}</td>
                      <td className={num}>
                        {r.employerPct !== null ? (
                          <>
                            {editing ? (
                              input(`${r.name} employer percentage of base salary`, r.employerPct, (v) => onChange({ id: r.id, employer_pct_of_base: v }), { percent: true, width: 'w-16' })
                            ) : (
                              <Money value={r.employer} />
                            )}
                            <span className={sub}>
                              {editing ? <Money value={r.employer} /> : <Percent value={r.employerPct} />} {editing ? 'a month' : 'of salary'}
                            </span>
                          </>
                        ) : editing ? (
                          input(`${r.name} employer monthly contribution`, r.employerMonthly, (v) => onChange({ id: r.id, employer_monthly: v }))
                        ) : (
                          <Money value={r.employer} />
                        )}
                      </td>
                      <td className={num}>
                        <Money value={r.employer.plus(r.yourMonthly)} />
                      </td>
                      <td className={num}>{editing ? input(`${r.name} years to retirement`, r.years, (v) => onChange({ id: r.id, years_to_retirement: Math.round(v) }), { width: 'w-14' }) : r.years}</td>
                      <td className={`${num} font-semibold`}>
                        <Money value={r.projected} />
                      </td>
                    </tr>
                  ))}
                  {mine.length > 1 && <Totals label={`${owner} total`} rows={mine} />}
                </Fragment>
              )
            })}
            <Totals label="All pensions" rows={rows} strong />
          </tbody>
        </table>
      )}

      <ul className="mt-4 list-disc space-y-1 border-t border-slate-100 pt-3 pl-4 text-xs text-slate-500">
        <li>
          Values come from the{' '}
          <Link className="underline" to="/accounts">
            Accounts
          </Link>{' '}
          page: record a new balance there.
        </li>
        <li>Contributions rise once a year at the contribution growth rate, and pots grow monthly. Change both rates in Settings.</li>
        <li>Vanessa’s retirement age and employer contribution are placeholders carried over from the workbook.</li>
        {editing && <li>Press Save beside a figure to keep a change.</li>}
      </ul>
    </Card>
  )
}
