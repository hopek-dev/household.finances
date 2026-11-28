import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Select } from '@/components/ui/field'
import { today, useAllowedEmails, useAssumptionRows, usePlannedSales, useSetAssumption, useUpdateSale } from '@/lib/data'
import { currentAssumptions } from '@/lib/finance'
import { formatGBP } from '@/lib/money'

const labels: Record<string, string> = {
  cash_growth: 'Cash growth (savings interest)',
  investment_growth: 'Investment growth',
  pension_growth: 'Pension growth',
  home_growth: 'Primary home growth',
  other_property_growth: 'Other property growth',
  mortgage_rate: 'Mortgage interest rate',
  inflation: 'Inflation',
  income_growth: 'Income growth',
  bonus_growth: 'Bonus growth',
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
  hope_employer_pension_pct: "Hope's employer pension (% of base salary)",
  vanessa_employer_pension_pct: "Vanessa's employer pension (% of base salary)",
  hope_years_to_retirement: "Hope's years to retirement",
  vanessa_years_to_retirement: "Vanessa's years to retirement",
  asset_sale_scenario: 'Planned asset sale proceeds go to',
  stale_balance_days: 'Flag balances older than (days)',
}

export function Settings() {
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
  const keys = [...latest.keys()].sort((a, b) => (labels[a] ?? a).localeCompare(labels[b] ?? b))

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Settings</h1>
      <ErrorNote error={setAssumption.error ?? updateSale.error} />

      <Card className="overflow-x-auto">
        <h2 className="mb-2 font-semibold">Assumptions</h2>
        <p className="mb-3 text-sm text-slate-600">
          Used by the wealth model, pensions and loans. Saving a change adds a new value effective today; the old one stays as history. Rates are entered as percentages.
        </p>
        <table className="w-full min-w-[36rem] text-sm">
          <tbody>
            {keys.map((key) => {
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
                        className="w-48"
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
                  <td className="py-2 text-xs text-slate-500">since {r.effective_from}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </Card>

      <Card className="overflow-x-auto">
        <h2 className="mb-2 font-semibold">Planned asset sales</h2>
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="py-1">Asset</th>
              <th className="py-1">Value today (£)</th>
              <th className="py-1">Sale month (1 = next month)</th>
            </tr>
          </thead>
          <tbody>
            {(sales.data ?? []).map((s) => (
              <tr key={s.id} className="border-t border-slate-100">
                <td className="py-2 pr-3">{s.asset}</td>
                <td className="py-2 pr-3">
                  <EditableNumber label={`${s.asset} value`} value={s.proceeds} onSave={(n) => updateSale.mutate({ id: s.id, proceeds: n })} />
                </td>
                <td className="py-2">
                  <EditableNumber label={`${s.asset} sale month`} value={s.sale_month} className="w-16" onSave={(n) => updateSale.mutate({ id: s.id, sale_month: Math.max(1, Math.round(n)) })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-slate-500">
          Where the proceeds go is the &quot;Planned asset sale proceeds go to&quot; assumption above. Value today is {formatGBP((sales.data ?? []).reduce((a, s) => a + s.proceeds, 0))} in total.
        </p>
      </Card>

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
    </div>
  )
}
