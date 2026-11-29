import { Link } from 'react-router-dom'
import { taxYearLabel } from '@/components/TaxYears'
import { useTaxYears } from '@/lib/data'
import { missingTaxYears } from '@/lib/finance'

/** Shown where take-home pay is used, when a calendar year draws on a tax year whose rates have not been added. */
export function TaxRatesWarning({ year }: { year: number }) {
  const taxYears = useTaxYears()
  const missing = missingTaxYears(taxYears.data ?? [], year)
  if (missing.length === 0) return null
  return (
    <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {missing.map((m) => (
        <p key={m.year}>
          There are no tax rates for {taxYearLabel(m.year)} yet, so take-home pay in {m.months} uses the {taxYearLabel(m.uses)} rates.
        </p>
      ))}
      <Link className="font-medium underline" to="/income-tax?tab=rates">
        Add the year on Income &amp; Tax
      </Link>
    </div>
  )
}
