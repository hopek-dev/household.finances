import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { ChartCard, ShareBar } from '@/components/charts'
import { useState } from 'react'
import { TaxYears, taxYearLabel } from '@/components/TaxYears'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote } from '@/components/ui/field'
import { today, useIncomeSources, useTaxYears, useUpdateIncome } from '@/lib/data'
import { computeTax, effectiveRate, pickTaxYear, taxParams, taxYearOf } from '@/lib/finance'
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
  const update = useUpdateIncome()
  const [chosen, setChosen] = useState<number | null>(null)

  const error = income.error ?? years.error
  if (income.isLoading || years.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />
  const currentYear = taxYearOf(today())
  const year = years.data?.find((y) => y.start_year === chosen) ?? pickTaxYear(years.data ?? [], today())
  if (!year) return <Card>No tax year parameters found. Seed them from the allowed_emails setup (see README).</Card>
  const params = taxParams(year)

  const people = (['Hope', 'Vanessa'] as const).map((person) => {
    const rows = (income.data ?? []).filter((r) => r.person === person)
    const salary = rows.find((r) => r.type === 'salary')
    const bonus = rows.find((r) => r.type === 'bonus')
    const result = computeTax(params, {
      salary: salary?.gross_annual ?? 0,
      bonus: bonus?.gross_annual ?? 0,
      salarySacrificeMonthly: salary?.salary_sacrifice_monthly ?? 0,
      bonusSacrifice: bonus?.bonus_sacrifice_annual ?? 0,
    })
    return { person, salary, bonus, result, gross: money(salary?.gross_annual ?? 0).plus(bonus?.gross_annual ?? 0) }
  })
  const gross = people.reduce((a, p) => a.plus(p.gross), money(0))
  const tax = people.reduce((a, p) => a.plus(p.result.totalTaxAndNi), money(0))
  const net = people.reduce((a, p) => a.plus(p.result.netAnnual), money(0))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={<>Income &amp; tax <span className="text-base font-normal text-slate-500">{taxYearLabel(year.start_year)}</span></>} description="Gross to take-home for each of you, using the tax year's own rates." />
      <ErrorNote error={update.error} />
      {!(years.data ?? []).some((y) => y.start_year === currentYear) && (
        <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm">
          There are no figures for the current tax year, {taxYearLabel(currentYear)}: the calculations below use {taxYearLabel(year.start_year)}. Add the year at the bottom of this page.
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
                <ChartCard key={person} title={`Where ${person}'s pay goes`} subtitle={<>Gross <Money value={pay} /> a year</>}>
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
            {people.map(({ person, salary, bonus, result }) => (
              <Card key={person}>
                <h2 className="mb-3 font-semibold">{person}</h2>
                <dl className="mb-4 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 text-sm">
                  <dt>Gross salary (annual)</dt>
                  <dd>{salary && <EditableNumber label={`${person} gross salary`} value={salary.gross_annual} onSave={(v) => update.mutate({ id: salary.id, gross_annual: v })} />}</dd>
                  <dt>Salary sacrifice (monthly)</dt>
                  <dd>
                    {salary && (
                      <EditableNumber label={`${person} salary sacrifice per month`} value={salary.salary_sacrifice_monthly} onSave={(v) => update.mutate({ id: salary.id, salary_sacrifice_monthly: v })} />
                    )}
                  </dd>
                  <dt>Gross bonus (annual)</dt>
                  <dd>{bonus && <EditableNumber label={`${person} gross bonus`} value={bonus.gross_annual} onSave={(v) => update.mutate({ id: bonus.id, gross_annual: v })} />}</dd>
                  <dt>Bonus sacrifice (annual)</dt>
                  <dd>
                    {bonus && (
                      <EditableNumber label={`${person} bonus sacrifice`} value={bonus.bonus_sacrifice_annual} onSave={(v) => update.mutate({ id: bonus.id, bonus_sacrifice_annual: v })} />
                    )}
                  </dd>
                </dl>
                <table className="w-full text-sm tabular-nums">
                  <tbody>
                    {[
                      ['Taxable pay (after sacrifice)', result.taxablePay],
                      ['Personal allowance after taper', result.adjustedPersonalAllowance],
                      ['Income tax: basic', result.incomeTax.basic],
                      ['Income tax: higher', result.incomeTax.higher],
                      ['Income tax: additional', result.incomeTax.additional],
                      ['National Insurance', result.ni.total],
                      ['Net salary', result.netSalary],
                      ['Tax and NI on the bonus', result.bonusTaxAndNi],
                      ['Net bonus', result.netBonus],
                      ['Net per month (salary only)', result.netMonthly],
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
              </Card>
            ))}
          </div>
          </>
        )}
        {tab === 'rates' && (
          <>
          <TaxYears rows={years.data ?? []} selected={year} current={currentYear} onSelect={setChosen} />
          </>
        )}
      </PageTabs>
    </div>
  )
}
