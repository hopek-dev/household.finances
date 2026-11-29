import { useState } from 'react'
import { AddPension } from '@/components/AddPension'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote } from '@/components/ui/field'
import {
  today,
  useAccounts,
  useAssumptionRows,
  useIncomeSources,
  usePensionPots,
  useRates,
  useRecordBalance,
  useSnapshots,
  useUpdatePension,
} from '@/lib/data'
import { currentAssumptions, numAssumption, potEmployerMonthly, projectPension, valueAccounts } from '@/lib/finance'
import { money } from '@/lib/money'
import { Money, Percent } from '@/components/ui/money'

export function Pensions() {
  const pots = usePensionPots()
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const { rates, isLoading: ratesLoading, error: ratesError } = useRates()
  const assumptionRows = useAssumptionRows()
  const income = useIncomeSources()
  const update = useUpdatePension()
  const record = useRecordBalance()
  const [adding, setAdding] = useState(false)

  const error = pots.error ?? accounts.error ?? snapshots.error ?? ratesError ?? assumptionRows.error ?? income.error
  if (pots.isLoading || accounts.isLoading || snapshots.isLoading || ratesLoading || assumptionRows.isLoading || income.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const a = currentAssumptions(assumptionRows.data ?? [], today())
  let growth, contributionGrowth
  try {
    growth = numAssumption(a, 'pension_growth')
    contributionGrowth = numAssumption(a, 'income_growth')
  } catch (e) {
    return <ErrorNote error={e} />
  }
  const valued = valueAccounts(accounts.data ?? [], snapshots.data ?? [], rates)
  const baseSalary = (person: string) => income.data?.find((i) => i.person === person && i.type === 'salary')?.gross_annual ?? 0

  // A pension whose account has been archived (Accounts page) drops off this list.
  const livePots = (pots.data ?? []).filter((p) => valued.find((v) => v.account.id === p.account_id)?.account.is_active !== false)
  const rows = livePots.map((p) => {
    const acct = valued.find((v) => v.account.id === p.account_id)
    const value = acct?.gbp ?? money(0)
    const employer = potEmployerMonthly(p, baseSalary(p.owner))
    const projected = projectPension({
      value,
      yourMonthly: p.your_monthly,
      employerMonthly: employer,
      yearsToRetirement: p.years_to_retirement,
      growth: p.growth_rate ?? growth,
      contributionGrowth: p.contribution_growth ?? contributionGrowth,
    })
    return { p, acct, value, employer, projected }
  })
  const total = rows.reduce((s, r) => s.plus(r.projected), money(0))
  const current = rows.reduce((s, r) => s.plus(r.value), money(0))

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Pensions</h1>
        <Button onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add pension'}</Button>
      </div>
      {adding && <AddPension rates={rates} onDone={() => setAdding(false)} />}
      <ErrorNote error={update.error ?? record.error} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {[
          ['Current value', <Money key="c" value={current} />],
          ['Projected at retirement', <Money key="p" value={total} />],
          ['Growth / contribution growth', <span key="g"><Percent value={growth} /> / <Percent value={contributionGrowth} /></span>],
        ].map(([label, value]) => (
          <Card key={String(label)} className="p-4">
            <p className="text-sm text-slate-600">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[56rem] text-sm">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="py-1 pr-2">Pot</th>
              <th className="py-1 pr-2">Owner</th>
              <th className="py-1 pr-2 text-right">Current value</th>
              <th className="py-1 pr-2">You / month</th>
              <th className="py-1 pr-2">Employer</th>
              <th className="py-1 pr-2">Years to retirement</th>
              <th className="py-1 text-right">Projected</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {rows.map(({ p, acct, value, employer, projected }) => (
              <tr key={p.id} className="border-t border-slate-100 align-top">
                <td className="py-2 pr-2">
                  {acct?.account.name ?? 'Unlinked'}
                  {p.provider && <span className="block text-xs text-slate-500">{p.provider}</span>}
                </td>
                <td className="py-2 pr-2">{p.owner}</td>
                <td className="py-2 pr-2 text-right">
                  {acct?.rate ? (
                    <>
                      <EditableNumber
                        label={`${acct.account.name} current value`}
                        value={acct.native?.toNumber() ?? 0}
                        onSave={(v) => v >= 0 && record.mutate({ account_id: p.account_id, native_value: v, fx_rate_to_gbp: acct.rate!.rate.toNumber() })}
                      />
                      <span className="block text-xs text-slate-500">
                        {acct.account.currency.trim() === 'GBP' ? '' : <>{acct.account.currency} = <Money value={value} />; </>}
                        {acct.asOf ? `as of ${acct.asOf}` : 'no value yet'}
                      </span>
                    </>
                  ) : (
                    <Money value={value} />
                  )}
                </td>
                <td className="py-2 pr-2">
                  <EditableNumber label={`${acct?.account.name} your monthly contribution`} value={p.your_monthly} onSave={(v) => update.mutate({ id: p.id, your_monthly: v })} />
                </td>
                <td className="py-2 pr-2">
                  {p.employer_pct_of_base !== null ? (
                    <>
                      <EditableNumber
                        label={`${acct?.account.name} employer percentage of base salary`}
                        value={p.employer_pct_of_base}
                        percent
                        className="w-20"
                        onSave={(v) => update.mutate({ id: p.id, employer_pct_of_base: v })}
                      />
                      <span className="block text-xs text-slate-500"><Money value={employer} /> / month from base salary</span>
                    </>
                  ) : (
                    <EditableNumber label={`${acct?.account.name} employer monthly contribution`} value={p.employer_monthly} onSave={(v) => update.mutate({ id: p.id, employer_monthly: v })} />
                  )}
                </td>
                <td className="py-2 pr-2">
                  <EditableNumber label={`${acct?.account.name} years to retirement`} value={p.years_to_retirement} className="w-16" onSave={(v) => update.mutate({ id: p.id, years_to_retirement: Math.max(0, Math.round(v)) })} />
                </td>
                <td className="py-2 text-right font-medium"><Money value={projected} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-xs text-slate-500">
          Saving a new current value records it as today&apos;s balance (earlier values are kept). Contributions are monthly and grow once a year at the contribution growth rate; the pot grows monthly. The employer figure comes from a percentage of base salary when one
          is set. Change growth rates in Settings. Vanessa&apos;s retirement age and employer contribution are placeholders carried over from the workbook.
        </p>
      </Card>
    </div>
  )
}
