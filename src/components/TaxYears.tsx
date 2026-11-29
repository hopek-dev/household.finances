import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Select } from '@/components/ui/field'
import { useSaveTaxYear, type TaxYearRow } from '@/lib/data'

export const taxYearLabel = (start: number) => `${start}/${String(start + 1).slice(2)}`

type Key = Exclude<keyof TaxYearRow, 'start_year'>

/** What each figure is called to someone using a screen reader (and in tests). */
const NAMES: Record<Key, string> = {
  personal_allowance: 'Personal allowance (£)',
  pa_taper_threshold: 'Allowance tapers above (£)',
  basic_limit: 'Width of the basic-rate band (£)',
  higher_limit: 'Additional rate starts at (£ of taxable income)',
  basic_rate: 'Basic rate',
  higher_rate: 'Higher rate',
  additional_rate: 'Additional rate',
  ni_primary_threshold: 'NI starts above (£)',
  ni_upper_earnings: 'NI upper earnings limit (£)',
  ni_main_rate: 'NI main rate',
  ni_upper_rate: 'NI rate above the upper limit',
}

function Panel({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <Card className="flex flex-col gap-4">
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-xs text-slate-500">{description}</p>
      </div>
      {children}
    </Card>
  )
}

const heading = 'pb-2 text-left text-xs font-medium uppercase tracking-wide text-slate-500'

/** The thresholds and rates for each tax year: view, correct, and add a year by copying the one before. */
export function TaxYears({ rows, selected, current, onSelect }: { rows: TaxYearRow[]; selected: TaxYearRow; current: number; onSelect: (year: number) => void }) {
  const save = useSaveTaxYear()
  const sorted = [...rows].sort((a, b) => a.start_year - b.start_year)
  const latest = sorted[sorted.length - 1]!
  // The missing current year first; otherwise the one after the latest.
  const toAdd = sorted.some((r) => r.start_year === current) ? latest.start_year + 1 : current
  const source = [...sorted].reverse().find((r) => r.start_year < toAdd) ?? latest

  const field = (key: Key, rate = false) => (
    <span className="inline-flex items-center gap-1.5">
      {!rate && <span className="text-sm text-slate-400">£</span>}
      <EditableNumber
        label={`${taxYearLabel(selected.start_year)} ${NAMES[key]}`}
        value={Number(selected[key])}
        percent={rate}
        className={rate ? 'w-20 text-right' : 'w-28 text-right'}
        onSave={(v) => v >= 0 && (!rate || v <= 1) && save.mutate({ ...selected, [key]: v })}
      />
    </span>
  )
  const figure = (key: Key, label: string, hint: string) => (
    <div className="rounded-xl bg-slate-50 p-3">
      <p className="text-sm font-medium">{label}</p>
      <p className="mb-2 text-xs text-slate-500">{hint}</p>
      {field(key)}
    </div>
  )
  const band = (name: string, threshold: ReactNode, rate: Key) => (
    <tr className="border-t border-slate-100">
      <td className="py-2 pr-3 font-medium">{name}</td>
      <td className="py-2 pr-3">{threshold}</td>
      <td className="py-2">{field(rate, true)}</td>
    </tr>
  )
  const bands = (label: string, children: ReactNode) => (
    <table className="w-full text-sm" aria-label={label}>
      <thead>
        <tr>
          <th className={heading}>Band</th>
          <th className={heading}>Threshold</th>
          <th className={heading}>Rate</th>
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  )
  const explain = (text: string, input: ReactNode) => (
    <span className="flex flex-col gap-1">
      <span className="text-xs text-slate-500">{text}</span>
      {input}
    </span>
  )

  return (
    <div className="flex flex-col gap-4 text-sm">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Tax year rates and thresholds</h2>
          <p className="text-xs text-slate-500">
            {taxYearLabel(selected.start_year)}: 6 April {selected.start_year} to 5 April {selected.start_year + 1}
            {selected.start_year === current ? ' · current year' : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select aria-label="Tax year" className="w-32" value={selected.start_year} onChange={(e) => onSelect(Number(e.target.value))}>
            {sorted.map((r) => (
              <option key={r.start_year} value={r.start_year}>
                {taxYearLabel(r.start_year)}
              </option>
            ))}
          </Select>
          <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate({ ...source, start_year: toAdd }, { onSuccess: () => onSelect(toAdd) })}>
            Add {taxYearLabel(toAdd)} (copy of {taxYearLabel(source.start_year)})
          </Button>
        </div>
        <ErrorNote error={save.error} />
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Income tax" description="England. The allowance is what is earned tax-free; bands apply to income above it.">
          <div className="grid gap-3 sm:grid-cols-2">
            {figure('personal_allowance', 'Personal allowance', 'Tax-free pay for the year')}
            {figure('pa_taper_threshold', 'Allowance tapers above', 'Reduced by £1 for every £2 over')}
          </div>
          {bands(
            'Income tax bands',
            <>
              {band('Basic', explain('Width of the band', field('basic_limit')), 'basic_rate')}
              {band('Higher', <span className="text-xs text-slate-500">From the top of the basic band</span>, 'higher_rate')}
              {band('Additional', explain('Starts at this taxable income', field('higher_limit')), 'additional_rate')}
            </>,
          )}
        </Panel>
        <Panel title="National Insurance" description="Employee contributions on pay after salary sacrifice.">
          {bands(
            'National Insurance bands',
            <>
              {band('Main', explain('Starts above', field('ni_primary_threshold')), 'ni_main_rate')}
              {band('Upper', explain('Above the upper earnings limit', field('ni_upper_earnings')), 'ni_upper_rate')}
            </>,
          )}
        </Panel>
      </div>
      <p className="text-xs text-slate-500">
        The 2025/26 and 2026/27 figures on GOV.UK were the same when checked on 29 November 2026. Rates are not fetched automatically: check them when you add a year. Press Save beside a figure to keep a
        change.
      </p>
    </div>
  )
}
