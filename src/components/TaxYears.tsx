import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Select } from '@/components/ui/field'
import { useSaveTaxYear, type TaxYearRow } from '@/lib/data'

export const taxYearLabel = (start: number) => `${start}/${String(start + 1).slice(2)}`

const FIELDS: { key: Exclude<keyof TaxYearRow, 'start_year'>; label: string; rate?: boolean }[] = [
  { key: 'personal_allowance', label: 'Personal allowance (£)' },
  { key: 'pa_taper_threshold', label: 'Allowance tapers above (£)' },
  { key: 'basic_limit', label: 'Width of the basic-rate band (£)' },
  { key: 'higher_limit', label: 'Additional rate starts at (£ of taxable income)' },
  { key: 'basic_rate', label: 'Basic rate', rate: true },
  { key: 'higher_rate', label: 'Higher rate', rate: true },
  { key: 'additional_rate', label: 'Additional rate', rate: true },
  { key: 'ni_primary_threshold', label: 'NI starts above (£)' },
  { key: 'ni_upper_earnings', label: 'NI upper earnings limit (£)' },
  { key: 'ni_main_rate', label: 'NI main rate', rate: true },
  { key: 'ni_upper_rate', label: 'NI rate above the upper limit', rate: true },
]

/** The thresholds and rates for each tax year: view, correct, and add a year by copying the one before. */
export function TaxYears({ rows, selected, current, onSelect }: { rows: TaxYearRow[]; selected: TaxYearRow; current: number; onSelect: (year: number) => void }) {
  const save = useSaveTaxYear()
  const sorted = [...rows].sort((a, b) => a.start_year - b.start_year)
  const latest = sorted[sorted.length - 1]!
  // The missing current year first; otherwise the one after the latest.
  const toAdd = sorted.some((r) => r.start_year === current) ? latest.start_year + 1 : current
  const source = [...sorted].reverse().find((r) => r.start_year < toAdd) ?? latest

  return (
    <Card className="text-sm">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">Tax year rates and thresholds</h2>
        <Select aria-label="Tax year" className="w-32" value={selected.start_year} onChange={(e) => onSelect(Number(e.target.value))}>
          {sorted.map((r) => (
            <option key={r.start_year} value={r.start_year}>
              {taxYearLabel(r.start_year)}
            </option>
          ))}
        </Select>
        <Button
          size="sm"
          variant="outline"
          disabled={save.isPending}
          onClick={() => save.mutate({ ...source, start_year: toAdd }, { onSuccess: () => onSelect(toAdd) })}
        >
          Add {taxYearLabel(toAdd)} (copy of {taxYearLabel(source.start_year)})
        </Button>
      </div>
      <ErrorNote error={save.error} />
      <dl className="grid max-w-3xl grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 md:grid-cols-[1fr_auto_1fr_auto]">
        {FIELDS.map((f) => (
          <div key={f.key} className="contents">
            <dt>{f.label}</dt>
            <dd>
              <EditableNumber
                label={`${taxYearLabel(selected.start_year)} ${f.label}`}
                value={Number(selected[f.key])}
                percent={f.rate ?? false}
                className="w-28"
                onSave={(v) => v >= 0 && (!f.rate || v <= 1) && save.mutate({ ...selected, [f.key]: v })}
              />
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-slate-500">
        England rates. The 2025/26 and 2026/27 figures on GOV.UK were the same when checked on 29 November 2026. Rates are not fetched automatically: check them when you add a year.
      </p>
    </Card>
  )
}
