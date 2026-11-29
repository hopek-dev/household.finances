import { useState, type ReactNode } from 'react'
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
const percent = (v: number) => `${Math.round(v * 10_000) / 100}%`

interface Band {
  name: string
  from: number
  /** The top of the band: read-only text, or the editable figure. Null when there is no limit. */
  to: ReactNode | null
  rate: ReactNode
}

const cell = 'py-2 text-right tabular-nums'

/** Both tables share their column widths, so every figure lines up down the card. */
function BandTable({ title, bands }: { title: string; bands: Band[] }) {
  return (
    <table className="w-full table-fixed text-sm" aria-label={`${title} bands`}>
      <colgroup>
        <col />
        <col className="w-[22%]" />
        <col className="w-[28%]" />
        <col className="w-[18%]" />
      </colgroup>
      <thead>
        <tr className="border-b border-slate-200 text-xs text-slate-500">
          <th className="py-2 text-left text-sm font-semibold text-slate-900">{title}</th>
          <th className="py-2 text-right font-medium">From</th>
          <th className="py-2 text-right font-medium">Up to</th>
          <th className="py-2 text-right font-medium">Rate</th>
        </tr>
      </thead>
      <tbody>
        {bands.map((b) => (
          <tr key={b.name} className="border-b border-slate-100 last:border-b-0">
            <td className="py-2 pr-2">{b.name}</td>
            <td className={`${cell} text-slate-600`}>{pounds(b.from)}</td>
            <td className={cell}>{b.to ?? <span className="text-slate-400">No limit</span>}</td>
            <td className={`${cell} font-semibold`}>{b.rate}</td>
          </tr>
        ))}
      </tbody>
    </table>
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
  const [editing, setEditing] = useState(false)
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
    <EditableNumber
      label={`${taxYearLabel(selected.start_year)} ${label}`}
      value={value}
      percent={rate}
      className={rate ? 'w-12 text-right' : 'w-20 text-right'}
      onSave={(v) => v >= 0 && (!rate || v <= 1) && onSave(v)}
    />
  )
  // Read as text until editing; the boxes then appear in the same places.
  const limit = (key: Key) => (editing ? input(NAMES[key], Number(selected[key]), (v) => store({ [key]: v })) : pounds(Number(selected[key])))
  const rate = (key: Key) => (editing ? input(NAMES[key], Number(selected[key]), (v) => store({ [key]: v }), true) : percent(Number(selected[key])))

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
    <div className="flex max-w-2xl flex-col gap-4 text-sm">
      <Card>
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Government rates and thresholds</h2>
            <p className="text-xs text-slate-500">England. The same for everyone, whatever they earn.</p>
            {differences.length === 0 && published && <p className="mt-1 text-xs font-medium text-green-800">✓ Matches GOV.UK</p>}
          </div>
          <div className="flex items-center gap-2">
            <Select aria-label="Tax year" className="w-28" value={selected.start_year} onChange={(e) => (setEditing(false), onSelect(Number(e.target.value)))}>
              {sorted.map((r) => (
                <option key={r.start_year} value={r.start_year}>
                  {taxYearLabel(r.start_year)}
                </option>
              ))}
            </Select>
            <Button variant="outline" aria-pressed={editing} onClick={() => setEditing(!editing)}>
              {editing ? 'Done' : 'Edit'}
            </Button>
          </div>
        </div>
        <ErrorNote error={save.error} />
        {differences.length > 0 && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-50 p-3 text-amber-900">
            <p>
              {differences.length} figure{differences.length === 1 ? ' differs' : 's differ'} from GOV.UK for this year.
            </p>
            <Button size="sm" variant="outline" disabled={save.isPending} onClick={usePublished}>
              Use GOV.UK figures
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-6">
          <div>
            <BandTable
              title="Income tax"
              bands={[
                { name: 'Personal allowance', from: 0, to: limit('personal_allowance'), rate: '0%' },
                {
                  name: 'Basic',
                  from: allowance + 1,
                  to: editing ? input(NAMES.basic_limit, basicEnd, (v) => v >= allowance && store({ basic_limit: v - allowance })) : pounds(basicEnd),
                  rate: rate('basic_rate'),
                },
                { name: 'Higher', from: basicEnd + 1, to: limit('higher_limit'), rate: rate('higher_rate') },
                { name: 'Additional', from: higherEnd + 1, to: null, rate: rate('additional_rate') },
              ]}
            />
            <div className="mt-2 flex flex-wrap items-center gap-1 text-xs text-slate-500">
              <span>The allowance falls by £1 for every £2 above</span>
              {editing ? input(NAMES.pa_taper_threshold, Number(selected.pa_taper_threshold), (v) => store({ pa_taper_threshold: v })) : <span>{pounds(Number(selected.pa_taper_threshold))},</span>}
              <span>so there is none from {pounds(noAllowanceFrom)}.</span>
            </div>
          </div>
          <BandTable
            title="National Insurance"
            bands={[
              { name: 'Not charged', from: 0, to: limit('ni_primary_threshold'), rate: '0%' },
              { name: 'Main', from: Number(selected.ni_primary_threshold) + 1, to: limit('ni_upper_earnings'), rate: rate('ni_main_rate') },
              { name: 'Upper', from: Number(selected.ni_upper_earnings) + 1, to: null, rate: rate('ni_upper_rate') },
            ]}
          />
        </div>

        {/* A missing current year can be added without opening the editor. */}
        {(editing || !sorted.some((r) => r.start_year === current)) && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="max-w-xs text-xs text-slate-500">Press Save beside a figure to keep a change. Rates are not fetched automatically.</p>
            <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate({ ...source, start_year: toAdd }, { onSuccess: () => onSelect(toAdd) })}>
              Add {taxYearLabel(toAdd)} (copy of {taxYearLabel(source.start_year)})
            </Button>
          </div>
        )}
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
