import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Select } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { useSaveTaxYear, type TaxYearRow } from '@/lib/data'
import { bandAmounts, differsFromGovUk, GOV_UK, taxParams, type TaxYearPay } from '@/lib/finance'
import { formatMoney } from '@/lib/money'

export const taxYearLabel = (start: number) => `${start}/${String(start + 1).slice(2)}`

type Key = Exclude<keyof TaxYearRow, 'start_year'>

/** What each figure is called to someone using a screen reader (and in tests). */
const NAMES: Record<Key, string> = {
  personal_allowance: 'Personal allowance (£)',
  pa_taper_threshold: 'Allowance tapers above (£)',
  basic_limit: 'Basic rate band ends at (£ of income)',
  higher_limit: 'Higher rate band ends at (£)',
  basic_rate: 'Basic rate',
  higher_rate: 'Higher rate',
  additional_rate: 'Additional rate',
  ni_primary_threshold: 'NI starts above (£)',
  ni_upper_earnings: 'NI upper earnings limit (£)',
  ni_main_rate: 'NI main rate',
  ni_upper_rate: 'NI rate above the upper limit',
}

const pounds = (v: number) => formatMoney(v, 'GBP').replace(/\.00$/, '')

// Band, income range and rate line up down the card; on a phone the band name takes its own line.
const COLUMNS = 'grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-x-4 gap-y-2 sm:grid-cols-[10rem_minmax(0,1fr)_7rem]'

function BandRow({ name, range, rate }: { name: string; range: ReactNode; rate: ReactNode }) {
  return (
    <div className={`${COLUMNS} border-t border-slate-100 py-3`}>
      <p className="col-span-2 font-medium sm:col-span-1">{name}</p>
      <div className="flex flex-wrap items-center gap-2">{range}</div>
      <div>{rate}</div>
    </div>
  )
}

function Headings({ title, middle }: { title: string; middle: string }) {
  return (
    <div className={`${COLUMNS} mt-6 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500`}>
      <h3 className="col-span-2 text-sm text-slate-900 sm:col-span-1">{title}</h3>
      <span className="hidden sm:block">{middle}</span>
      <span className="hidden sm:block">Rate</span>
    </div>
  )
}

/**
 * A tax year's published thresholds and rates, set out as GOV.UK does, and beside them how far each person's own pay
 * reaches into the bands. The figures are the same for everyone; only the pay differs.
 */
export function TaxYears({
  rows,
  selected,
  current,
  onSelect,
  people,
}: {
  rows: TaxYearRow[]
  selected: TaxYearRow
  current: number
  onSelect: (year: number) => void
  people: ({ person: string } & TaxYearPay)[]
}) {
  const save = useSaveTaxYear()
  const sorted = [...rows].sort((a, b) => a.start_year - b.start_year)
  const latest = sorted[sorted.length - 1]!
  // The missing current year first; otherwise the one after the latest.
  const toAdd = sorted.some((r) => r.start_year === current) ? latest.start_year + 1 : current
  const source = [...sorted].reverse().find((r) => r.start_year < toAdd) ?? latest

  const params = taxParams(selected)
  const allowance = Number(selected.personal_allowance)
  const basicEnd = allowance + Number(selected.basic_limit)
  const higherEnd = Number(selected.higher_limit)
  const noAllowanceFrom = Number(selected.pa_taper_threshold) + 2 * allowance
  const differences = differsFromGovUk(selected.start_year, params)
  const published = GOV_UK[selected.start_year]

  const store = (values: Partial<TaxYearRow>) => save.mutate({ ...selected, ...values })
  const input = (label: string, value: number, onSave: (v: number) => void, rate = false) => (
    <span className="inline-flex items-center gap-1.5">
      {!rate && <span className="text-slate-400">£</span>}
      <EditableNumber
        label={`${taxYearLabel(selected.start_year)} ${label}`}
        value={value}
        percent={rate}
        className={rate ? 'w-16 text-right' : 'w-24 text-right'}
        onSave={(v) => v >= 0 && (!rate || v <= 1) && onSave(v)}
      />
    </span>
  )
  const amount = (key: Key) => input(NAMES[key], Number(selected[key]), (v) => store({ [key]: v }))
  const rate = (key: Key) => input(NAMES[key], Number(selected[key]), (v) => store({ [key]: v }), true)
  const words = (text: string) => <span className="text-slate-600">{text}</span>

  const usePublished = () =>
    published &&
    store({
      personal_allowance: Number(published.personalAllowance),
      pa_taper_threshold: Number(published.paTaperThreshold),
      basic_limit: Number(published.basicLimit),
      higher_limit: Number(published.higherLimit),
      basic_rate: Number(published.basicRate),
      higher_rate: Number(published.higherRate),
      additional_rate: Number(published.additionalRate),
      ni_primary_threshold: Number(published.niPrimaryThreshold),
      ni_upper_earnings: Number(published.niUpperEarnings),
      ni_main_rate: Number(published.niMainRate),
      ni_upper_rate: Number(published.niUpperRate),
    })

  const personRows: [string, (p: (typeof people)[number]) => number][] = [
    ['Pay after sacrifice', (p) => p.result.taxablePay.toNumber()],
    ['Personal allowance', (p) => p.result.adjustedPersonalAllowance.toNumber()],
    ['Taxed at basic rate', (p) => bandAmounts(params, p.result).basic.toNumber()],
    ['Taxed at higher rate', (p) => bandAmounts(params, p.result).higher.toNumber()],
    ['Taxed at additional rate', (p) => bandAmounts(params, p.result).additional.toNumber()],
    ['Income tax', (p) => p.result.incomeTax.total.toNumber()],
    ['National Insurance', (p) => p.result.ni.total.toNumber()],
  ]

  return (
    <div className="flex max-w-3xl flex-col gap-4 text-sm">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Government rates and thresholds</h2>
            <p className="text-xs text-slate-500">
              England, 6 April {selected.start_year} to 5 April {selected.start_year + 1}. The same for everyone, whatever they earn.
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
        {differences.length > 0 ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 p-3 text-amber-900">
            <p>
              {differences.length} figure{differences.length === 1 ? ' differs' : 's differ'} from GOV.UK for this year.
            </p>
            <Button size="sm" variant="outline" disabled={save.isPending} onClick={usePublished}>
              Use GOV.UK figures
            </Button>
          </div>
        ) : (
          published && <p className="mt-3 rounded-lg bg-green-50 p-3 text-green-900">These match GOV.UK for this year.</p>
        )}

        <Headings title="Income tax" middle="Income" />
        <BandRow name="Personal allowance" range={<>{words('Up to')} {amount('personal_allowance')}</>} rate={words('0%')} />
        <BandRow
          name="Basic rate"
          range={
            <>
              {words(`${pounds(allowance + 1)} to`)}
              {input(NAMES.basic_limit, basicEnd, (v) => v >= allowance && store({ basic_limit: v - allowance }))}
            </>
          }
          rate={rate('basic_rate')}
        />
        <BandRow name="Higher rate" range={<>{words(`${pounds(basicEnd + 1)} to`)} {amount('higher_limit')}</>} rate={rate('higher_rate')} />
        <BandRow name="Additional rate" range={words(`Over ${pounds(higherEnd)}`)} rate={rate('additional_rate')} />
        <div className="rounded-lg bg-slate-50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            {words('The allowance falls by £1 for every £2 of income above')} {amount('pa_taper_threshold')}
          </div>
          <p className="mt-1 text-xs text-slate-500">So there is none from {pounds(noAllowanceFrom)}.</p>
        </div>

        <Headings title="National Insurance" middle="Pay" />
        <BandRow name="Not charged" range={<>{words('Up to')} {amount('ni_primary_threshold')}</>} rate={words('0%')} />
        <BandRow name="Main rate" range={<>{words(`${pounds(Number(selected.ni_primary_threshold))} to`)} {amount('ni_upper_earnings')}</>} rate={rate('ni_main_rate')} />
        <BandRow name="Upper rate" range={words(`Over ${pounds(Number(selected.ni_upper_earnings))}`)} rate={rate('ni_upper_rate')} />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <p className="max-w-sm text-xs text-slate-500">Press Save beside a figure to keep a change. Rates are not fetched automatically: check them when you add a year.</p>
          <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate({ ...source, start_year: toAdd }, { onSuccess: () => onSelect(toAdd) })}>
            Add {taxYearLabel(toAdd)} (copy of {taxYearLabel(source.start_year)})
          </Button>
        </div>
      </Card>

      <Card>
        <h2 className="text-base font-semibold">How they apply to each of you</h2>
        <p className="mb-3 text-xs text-slate-500">Worked out separately from each person’s own pay in {taxYearLabel(selected.start_year)}.</p>
        <dl aria-label="Bands by person">
          <div className="grid grid-cols-[minmax(0,1fr)_repeat(2,minmax(0,7.5rem))] gap-x-3 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            <span />
            {people.map((p) => (
              <span key={p.person} className="text-right">
                {p.person}
              </span>
            ))}
          </div>
          {personRows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[minmax(0,1fr)_repeat(2,minmax(0,7.5rem))] gap-x-3 border-t border-slate-100 py-2">
              <dt className="text-slate-600">{label}</dt>
              {people.map((p) => (
                <dd key={p.person} className="text-right tabular-nums">
                  <Money value={value(p)} />
                </dd>
              ))}
            </div>
          ))}
        </dl>
      </Card>
    </div>
  )
}
