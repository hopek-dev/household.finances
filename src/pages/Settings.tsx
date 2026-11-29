import { SetPassword } from '@/components/SetPassword'
import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { today, useAllowedEmails, useAssumptionRows, usePlannedSales, useSetAssumption, useUpdateSale } from '@/lib/data'
import { currentAssumptions } from '@/lib/finance'

import { Money } from '@/components/ui/money'

const labels: Record<string, string> = {
  cash_growth: 'Cash growth (savings interest)',
  investment_growth: 'Investment growth',
  pension_growth: 'Pension growth',
  home_growth: 'Primary home growth',
  other_property_growth: 'Other property growth',
  mortgage_rate: 'Mortgage interest rate',
  inflation: 'Inflation',
  income_growth: 'Income growth',
  cash_buffer_months: 'Cash buffer (months of spending)',
  mortgage_monthly_payment: 'Mortgage payment per month (£)',
  hope_loan_rate: "Hope's student loan rate",
  vanessa_loan_rate: "Vanessa's student loan rate",
  hope_loan_monthly_payment: "Hope's loan payment per month (£)",
  vanessa_loan_monthly_payment: "Vanessa's loan payment per month (£)",
  hope_loan_annual_lump: "Hope's May lump sum (£)",
  loan1_payment_after_sales: 'Loan 1 payment after asset sales (£)',
  loan2_payment_after_sales: 'Loan 2 payment after asset sales (£)',
  loan_payoff_target_months: 'Target months to clear Hope’s loan',
  asset_sale_scenario: 'Planned asset sale proceeds go to',
  stale_balance_days: 'Flag balances older than (days)',
}

/** When Vanessa's loan repayments begin. Undecided means no payments are assumed; once set, they are triggered on that month. */
function VanessaStart({ current }: { current: string }) {
  const set = useSetAssumption()
  const [month, setMonth] = useState(current)
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month)
  return (
    <Card>
      <h2 className="mb-1 font-semibold">Vanessa&apos;s loan repayments</h2>
      <p className="mb-3 text-sm text-slate-600">
        The month her payments begin, whatever Hope&apos;s loans are doing. Until you set one, no payments are assumed and her interest is added to her balance. Once set, repayments start in that
        month, so you can pick the date as soon as it is decided.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Starts paying from">
          <Input aria-label="Vanessa starts paying from" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </Field>
        <Button disabled={!valid || month === current || set.isPending} onClick={() => set.mutate({ key: 'vanessa_loan_start', value_type: 'text', value_text: month, notes: 'Month Vanessa starts repaying her loan' })}>
          Save start date
        </Button>
        <Button
          variant="outline"
          disabled={current === '' || set.isPending}
          onClick={() => {
            setMonth('')
            set.mutate({ key: 'vanessa_loan_start', value_type: 'text', value_text: '', notes: 'Not decided yet' })
          }}
        >
          Not decided yet
        </Button>
      </div>
      <p className="mt-2 text-sm" role="status">
        {current ? `Payments are assumed to start in ${current}.` : 'No start date is set: no payments are assumed.'}
      </p>
      <ErrorNote error={set.error} />
    </Card>
  )
}

/**
 * Carried over from the spreadsheet and read by nothing: bonuses are set on Income & Tax, and each pension pot holds its
 * own employer share and years to retirement. Not shown; any stored values are kept.
 */
const RETIRED = new Set(['bonus_growth', 'hope_employer_pension_pct', 'vanessa_employer_pension_pct', 'hope_years_to_retirement', 'vanessa_years_to_retirement'])

/** Assumptions by what they drive; anything not listed appears under "Other". */
const GROUPS: [string, string[]][] = [
  ['Growth and inflation', ['investment_growth', 'pension_growth', 'cash_growth', 'income_growth', 'inflation']],
  ['Property and mortgage', ['home_growth', 'other_property_growth', 'mortgage_rate', 'asset_sale_scenario']],
  ['Student loans', ['hope_loan_rate', 'hope_loan_monthly_payment', 'hope_loan_annual_lump', 'loan_payoff_target_months', 'loan1_payment_after_sales', 'loan2_payment_after_sales', 'vanessa_loan_rate', 'vanessa_loan_monthly_payment']],
  ['Cash and housekeeping', ['cash_buffer_months', 'stale_balance_days']],
]

const TABS = [
  { key: 'assumptions', label: 'Assumptions' },
  { key: 'loans', label: 'Loans and asset sales' },
  { key: 'access', label: 'Sign-in access' },
] as const

export function Settings() {
  const [tab, setTab] = usePageTab(TABS)
  const rows = useAssumptionRows()
  const sales = usePlannedSales()
  const emails = useAllowedEmails()
  const setAssumption = useSetAssumption()
  const updateSale = useUpdateSale()

  const error = rows.error ?? sales.error ?? emails.error
  if (rows.isLoading || sales.isLoading || emails.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const all = rows.data ?? []
  const now = currentAssumptions(all, today())
  const latest = new Map<string, (typeof all)[number]>()
  for (const r of all) {
    if (r.effective_from > today()) continue
    const cur = latest.get(r.key)
    if (!cur || r.effective_from > cur.effective_from) latest.set(r.key, r)
  }
  const keys = [...latest.keys()].filter((k) => !RETIRED.has(k) && k !== 'vanessa_loan_start' && k !== 'hope_lump_overrides' && !k.startsWith('gbpusd_') && !k.startsWith('budget_') && k !== 'mortgage_monthly_payment' && k !== 'provider_list' && !k.startsWith('wealth_') && k !== 'holdings_mix' && k !== 'month_start_rules' && k !== 'pay_changes').sort((a, b) => (labels[a] ?? a).localeCompare(labels[b] ?? b))

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Settings" description="The assumptions behind the projections, the loan plan and who can sign in." />
      <ErrorNote error={setAssumption.error ?? updateSale.error} />




      <PageTabs tabs={TABS} active={tab} onChange={setTab} label="Settings views">
        {tab === 'assumptions' && (
          <>
          <p className="text-sm text-slate-500">Used by the wealth model, pensions and loans. A change takes effect today and the old value is kept as history. The mortgage payment is the Mortgage line of the budget.</p>
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            {[...GROUPS, ['Other', keys.filter((k) => !GROUPS.some(([, g]) => g.includes(k)))] as [string, string[]]].map(([title, group]) => {
              const list = group.filter((k) => keys.includes(k))
              if (list.length === 0) return null
              return (
                <Card key={title}>
                  <h2 className="mb-2 text-base font-semibold">{title}</h2>
                  <table className="w-full text-sm">
                    <tbody>
                      {list.map((key) => {
                        const r = latest.get(key)!
                        const label = labels[key] ?? key
                        const v = now.get(key)
                        return (
                          <tr key={key} className="border-t border-slate-100">
                            <td className="py-2 pr-3">
                              {label}
                              {r.notes && <span className="block text-xs text-slate-500">{r.notes}</span>}
                            </td>
                            <td className="py-2 pr-3">
                              {key === 'asset_sale_scenario' ? (
                                <Select
                                  aria-label={label}
                                  className="w-40"
                                  value={String(v)}
                                  onChange={(e) => setAssumption.mutate({ key, value_type: 'text', value_text: e.target.value })}
                                >
                                  <option value="stocks_shares">Stocks &amp; shares</option>
                                  <option value="debt_paydown">Debt paydown</option>
                                </Select>
                              ) : (
                                <EditableNumber
                                  label={label}
                                  value={Number(v)}
                                  percent={r.value_type === 'rate'}
                                  onSave={(n) => setAssumption.mutate({ key, value_type: r.value_type as 'rate', value_numeric: r.value_type === 'integer' ? Math.round(n) : n })}
                                />
                              )}
                            </td>
                            <td className="py-2 text-xs whitespace-nowrap text-slate-500 max-sm:hidden">since {r.effective_from}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </Card>
              )
            })}
          </div>
          </>
        )}
        {tab === 'loans' && (
          <>
          <VanessaStart key={String(now.get('vanessa_loan_start') ?? '')} current={typeof now.get('vanessa_loan_start') === 'string' ? (now.get('vanessa_loan_start') as string) : ''} />
          <Card className="overflow-x-auto">
            <h2 className="mb-2 font-semibold">Planned asset sales</h2>
            <table className="w-full min-w-[32rem] text-sm">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="py-1">Asset</th>
                  <th className="py-1">Planned</th>
                  <th className="py-1">Value today (from Accounts)</th>
                  <th className="py-1">Sale month (1 = next month)</th>
                </tr>
              </thead>
              <tbody>
                {(sales.data ?? []).map((s) => (
                  <tr key={s.id} className="border-t border-slate-100">
                    <td className="py-2 pr-3">{s.asset}</td>
                    <td className="py-2 pr-3">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          aria-label={`Plan to sell ${s.asset}`}
                          checked={s.planned}
                          disabled={updateSale.isPending}
                          // Any amount above zero marks it as planned; the value itself comes from the account.
                          onChange={(e) => updateSale.mutate({ id: s.id, proceeds: e.target.checked ? 1 : 0 })}
                        />
                        Plan to sell
                      </label>
                    </td>
                    <td className="py-2 pr-3 tabular-nums">
                      {s.planned ? <Money value={s.proceeds} /> : '—'}
                      {s.planned && !s.account_id && <span className="block text-xs text-slate-500">no account linked</span>}
                    </td>
                    <td className="py-2">
                      <EditableNumber label={`${s.asset} sale month`} value={s.sale_month} className="w-16" onSave={(n) => updateSale.mutate({ id: s.id, sale_month: Math.max(1, Math.round(n)) })} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">
              Values come from the <Link className="underline" to="/accounts">Accounts</Link> page. Where the proceeds go is the &quot;Planned asset sale proceeds go to&quot; assumption above. Value today is <Money value={(sales.data ?? []).reduce((a, s) => a + s.proceeds, 0)} /> in total.
            </p>
          </Card>
          </>
        )}
        {tab === 'access' && (
          <>
          <SetPassword />
          <Card>
            <h2 className="mb-2 font-semibold">Who can sign in</h2>
            <ul className="text-sm">
              {(emails.data ?? []).map((e) => (
                <li key={e.email}>
                  {e.display_name}: {e.email}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-slate-500">Read-only here. Change the allowed_emails table from the Supabase dashboard (README: &quot;Who can sign in&quot;).</p>
          </Card>
          </>
        )}
      </PageTabs>
    </div>
  )
}
