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

// Label, amount and rate line up down the whole card; on a phone the label takes its own line.
const COLUMNS = 'grid grid-cols-2 items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_10rem_7.5rem]'

function Row({ label, hint, amount, rate }: { label: string; hint: string; amount?: ReactNode; rate?: ReactNode }) {
  return (
    <div className={`${COLUMNS} border-t border-slate-100 py-3`}>
      <div className="col-span-2 sm:col-span-1">
        <p className="font-medium">{label}</p>
        <p className="text-xs text-slate-500">{hint}</p>
      </div>
      <div className={amount ? '' : 'hidden sm:block'}>{amount}</div>
      <div>{rate}</div>
    </div>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      <div className={`${COLUMNS} pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500`}>
        <h3 className="col-span-2 text-sm text-slate-900 sm:col-span-1">{title}</h3>
        <span className="hidden sm:block">Amount</span>
        <span className="hidden sm:block">Rate</span>
      </div>
      {children}
    </section>
  )
}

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
      {!rate && <span className="text-slate-400">£</span>}
      <EditableNumber
        label={`${taxYearLabel(selected.start_year)} ${NAMES[key]}`}
        value={Number(selected[key])}
        percent={rate}
        className={rate ? 'w-16 text-right' : 'w-28 text-right'}
        onSave={(v) => v >= 0 && (!rate || v <= 1) && save.mutate({ ...selected, [key]: v })}
      />
    </span>
  )

  return (
    <Card className="max-w-3xl text-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Rates and thresholds</h2>
          <p className="text-xs text-slate-500">
            6 April {selected.start_year} to 5 April {selected.start_year + 1}
            {selected.start_year === current ? ' · current year' : ''}
          </p>
        </div>
        <Select aria-label="Tax year" className="w-32" value={selected.start_year} onChange={(e) => onSelect(Number(e.target.value))}>
          {sorted.map((r) => (
            <option key={r.start_year} value={r.start_year}>
              {taxYearLabel(r.start_year)}
            </option>
          ))}
        </Select>
      </div>
      <ErrorNote error={save.error} />

      <Group title="Income tax">
        <Row label="Personal allowance" hint="Tax-free pay for the year" amount={field('personal_allowance')} />
        <Row label="Allowance taper" hint="£1 lost for every £2 earned above this" amount={field('pa_taper_threshold')} />
        <Row label="Basic rate" hint="Amount is the width of the band" amount={field('basic_limit')} rate={field('basic_rate', true)} />
        <Row label="Higher rate" hint="From the top of the basic band" rate={field('higher_rate', true)} />
        <Row label="Additional rate" hint="Amount is the taxable income it starts at" amount={field('higher_limit')} rate={field('additional_rate', true)} />
      </Group>
      <Group title="National Insurance">
        <Row label="Main rate" hint="On pay above this amount" amount={field('ni_primary_threshold')} rate={field('ni_main_rate', true)} />
        <Row label="Upper rate" hint="On pay above this amount" amount={field('ni_upper_earnings')} rate={field('ni_upper_rate', true)} />
      </Group>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
        <p className="max-w-md text-xs text-slate-500">
          England. Press Save beside a figure to keep a change. Rates are not fetched automatically: the 2025/26 and 2026/27 figures on GOV.UK matched when checked on 29 November 2026.
        </p>
        <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate({ ...source, start_year: toAdd }, { onSuccess: () => onSelect(toAdd) })}>
          Add {taxYearLabel(toAdd)} (copy of {taxYearLabel(source.start_year)})
        </Button>
      </div>
    </Card>
  )
}
