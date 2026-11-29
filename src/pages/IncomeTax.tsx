import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { ChartCard, ShareBar } from '@/components/charts'
import { useState } from 'react'
import { TaxYears, taxYearLabel } from '@/components/TaxYears'
import { monthLabel, PayPackageEditor } from '@/components/PayPackage'
import { Card } from '@/components/ui/card'
import { ErrorNote, Select } from '@/components/ui/field'
import { today, useAssumptionRows, useIncomeSources, useTaxYears } from '@/lib/data'
import { currentAssumptions, effectiveRate, parsePayChanges, payForTaxYear, pickTaxYear, taxParams, taxYearOf } from '@/lib/finance'
import { money } from '@/lib/money'
import { Money, Percent } from '@/components/ui/money'

const rate = (d: { times: (n: number) => { toFixed: (n: number) => string } }) => `${d.times(100).toFixed(1)}%`

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'details', label: 'Pay and calculation' },
  { key: 'rates', label: 'Tax year rates' },
] as const

export function IncomeTax() {
  const [tab, setTab] = usePageTab(TABS)
  const income = useIncomeSources()
  const years = useTaxYears()
  const assumptionRows = useAssumptionRows()
  const currentYear = taxYearOf(today())
  // The UK tax year being looked at, and separately the year whose rates are being edited.
  const [shown, setShown] = useState(currentYear)
  const [chosen, setChosen] = useState<number | null>(null)

  const error = income.error ?? years.error ?? assumptionRows.error
  if (income.isLoading || years.isLoading || assumptionRows.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />
  const rates = pickTaxYear(years.data ?? [], `${shown}-06-01`)
  const editing = years.data?.find((y) => y.start_year === chosen) ?? rates
  if (!rates || !editing) return <Card>No tax year parameters found. Seed them from the allowed_emails setup (see README).</Card>
  const params = taxParams(rates)
  const changes = parsePayChanges(currentAssumptions(assumptionRows.data ?? [], today()).get('pay_changes'))

  const people = (['Hope', 'Vanessa'] as const).map((person) => ({ person, ...payForTaxYear(params, income.data ?? [], changes, person, shown) }))
  const gross = people.reduce((a, p) => a.plus(p.gross), money(0))
  const tax = people.reduce((a, p) => a.plus(p.result.totalTaxAndNi), money(0))
  const net = people.reduce((a, p) => a.plus(p.result.netAnnual), money(0))

  const yearChoices = [...new Set([...(years.data ?? []).map((y) => y.start_year), currentYear - 1, currentYear, currentYear + 1, currentYear + 2])].sort((a, b) => a - b)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={<>Income &amp; tax <span className="text-base font-normal text-slate-500">{taxYearLabel(shown)}</span></>}
        description={`UK tax year, 6 April ${shown} to 5 April ${shown + 1}. Gross to take-home for each of you.`}
        actions={
          <Select aria-label="UK tax year" className="w-44" value={shown} onChange={(e) => (setShown(Number(e.target.value)), setChosen(null))}>
            {yearChoices.map((y) => (
              <option key={y} value={y}>
                {taxYearLabel(y)}
                {y === currentYear ? ' (current)' : ''}
              </option>
            ))}
          </Select>
        }
      />
      {rates.start_year !== shown && (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          There are no rates for {taxYearLabel(shown)} yet, so {taxYearLabel(rates.start_year)} rates are used. Check them against GOV.UK and add the year on the Tax year rates tab.
        </p>
      )}

      <PageTabs tabs={TABS} active={tab} onChange={setTab} label="Income and tax views">
        {tab === 'overview' && (
          <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Gross income', <Money key="g" value={gross} />],
              ['Income tax + NI', <Money key="t" value={tax} />],
              ['Net income', <Money key="n" value={net} />],
              ['Effective rate', <Percent key="e" value={effectiveRate(tax, gross)} />],
            ].map(([label, value]) => (
              <Card key={String(label)} className="p-4">
                <p className="text-sm text-slate-600">{label}</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
              </Card>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {people
              .filter((x) => x.gross.gt(0))
              .map(({ person, gross: pay, result }) => (
                <ChartCard key={person} title={`Where ${person}'s pay goes`} subtitle={<>Gross <Money value={pay} /> in {taxYearLabel(shown)}</>}>
                  <ShareBar
                    label={`${person}'s gross pay`}
                    data={[
                      { name: 'Take-home', value: result.netAnnual.toDecimalPlaces(0).toNumber(), color: 'var(--series-1)' },
                      { name: 'Income tax', value: result.incomeTax.total.toDecimalPlaces(0).toNumber(), color: 'var(--series-2)' },
                      { name: 'National Insurance', value: result.ni.total.toDecimalPlaces(0).toNumber(), color: 'var(--series-3)' },
                      { name: 'Salary and bonus sacrifice', value: pay.minus(result.taxablePay).toDecimalPlaces(0).toNumber(), color: 'var(--series-4)' },
                    ]}
                  />
                </ChartCard>
              ))}
          </div>
          <p className="text-xs text-slate-500">
            One calculation for both people, with salary and bonus sacrifice applied (the workbook used a simpler, sacrifice-free figure for its dashboard rate, which showed 40.7% for
            the same income). The effective rate is tax and NI divided by gross pay before sacrifice.
          </p>
          </>
        )}
        {tab === 'details' && (
          <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {people.map(({ person, result, months }) => (
              <Card key={person}>
                <h2 className="mb-3 font-semibold">{person}</h2>
                <PayPackageEditor person={person} rows={income.data ?? []} changes={changes} />
                <p className="mb-1 text-sm font-medium">Tax year {taxYearLabel(shown)}</p>
                <table className="w-full text-sm tabular-nums">
                  <tbody>
                    {[
                      ['Taxable pay in the year (after sacrifice)', result.taxablePay],
                      ['Personal allowance after taper', result.adjustedPersonalAllowance],
                      ['Income tax: basic', result.incomeTax.basic],
                      ['Income tax: higher', result.incomeTax.higher],
                      ['Income tax: additional', result.incomeTax.additional],
                      ['National Insurance', result.ni.total],
                      ['Net salary', result.netSalary],
                      ['Tax and NI on the bonus', result.bonusTaxAndNi],
                      ['Net bonus', result.netBonus],
                    ].map(([label, v]) => (
                      <tr key={label as string} className="border-t border-slate-100">
                        <td className="py-1">{label as string}</td>
                        <td className="py-1 text-right"><Money value={v as never} /></td>
                      </tr>
                    ))}
                    <tr className="border-t border-slate-100">
                      <td className="py-1">Rate on the bonus</td>
                      <td className="py-1 text-right">{rate(result.impliedBonusRate)}</td>
                    </tr>
                  </tbody>
                </table>
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer font-medium">Take-home month by month</summary>
                  <table className="mt-2 w-full tabular-nums" aria-label={`${person} take-home by month`}>
                    <thead>
                      <tr className="text-left text-slate-600">
                        <th className="py-1">Month</th>
                        <th className="py-1 text-right">Salary</th>
                        <th className="py-1 text-right">Bonus</th>
                        <th className="py-1 text-right">Take-home</th>
                      </tr>
                    </thead>
                    <tbody>
                      {months.map((m) => (
                        <tr key={m.month} className="border-t border-slate-100">
                          <td className="py-1">{monthLabel(m.month)}</td>
                          <td className="py-1 text-right"><Money value={m.netSalary} /></td>
                          <td className="py-1 text-right">{m.netBonus.isZero() ? '—' : <Money value={m.netBonus} />}</td>
                          <td className="py-1 text-right"><Money value={m.netSalary.plus(m.netBonus)} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </details>
              </Card>
            ))}
          </div>
          </>
        )}
        {tab === 'rates' && (
          <>
          <TaxYears rows={years.data ?? []} selected={editing} current={currentYear} onSelect={setChosen} />
          </>
        )}
      </PageTabs>
    </div>
  )
}
