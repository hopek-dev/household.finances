import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router-dom'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { today, useAccounts, useAssumptions, useRates, useSnapshots } from '@/lib/data'
import { gbpToUsd, isStale, rateTable, summariseNetWorth, toBalances, valueAccounts, type AccountType } from '@/lib/finance'
import { formatCompactGBP } from '@/lib/money'
import { Money } from '@/components/ui/money'

const typeLabels: Record<AccountType, string> = {
  cash: 'Cash',
  stocks_shares: 'Stocks & Shares',
  pension: 'Pensions',
  property: 'Primary home',
  other_property: 'Other property',
  liability: 'Liabilities',
}

function Kpi({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-sm text-slate-600">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-slate-500">{sub}</p>}
    </Card>
  )
}

export function Dashboard() {
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const { rates, error: ratesError, isLoading: ratesLoading } = useRates()
  const assumptions = useAssumptions()

  const error = accounts.error ?? snapshots.error ?? ratesError ?? assumptions.error
  if (accounts.isLoading || snapshots.isLoading || ratesLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const valued = valueAccounts(accounts.data ?? [], snapshots.data ?? [], rates)
  const active = valued.filter((v) => v.account.is_active)
  if (active.length === 0) {
    return (
      <Card>
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <p className="mt-2 text-slate-600">
          No accounts yet. <Link className="underline" to="/accounts">Add accounts and balances</Link> to see your net worth.
        </p>
      </Card>
    )
  }

  const s = summariseNetWorth(toBalances(valued), rateTable(rates))
  const usd = rates.USD ? <Money value={gbpToUsd(s.netWorth, rates.USD.rate)} currency="USD" /> : undefined
  const threshold = Number(assumptions.data?.get('stale_balance_days')?.value_numeric ?? 30)
  const staleAccounts = active.filter((v) => isStale(v.asOf, today(), threshold))
  const missingRates = [...new Set(active.filter((v) => !v.rate).map((v) => v.account.currency))]
  const staleRates = Object.entries(rates).filter(([c, r]) => c !== 'GBP' && isStale(r.asOf, today(), threshold))

  const chart = (['cash', 'stocks_shares', 'pension', 'property', 'other_property', 'liability'] as AccountType[]).map((t) => ({
    name: typeLabels[t],
    value: s.byType[t].toDecimalPlaces(0).toNumber() * (t === 'liability' ? -1 : 1),
  }))

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-xl font-semibold">Dashboard</h1>

      {(staleAccounts.length > 0 || missingRates.length > 0 || staleRates.length > 0) && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-sm" role="status">
          {staleAccounts.length > 0 && (
            <p>
              {staleAccounts.length} balance{staleAccounts.length > 1 ? 's' : ''} older than {threshold} days or missing:{' '}
              {staleAccounts.map((v) => v.account.name).join(', ')}. <Link className="underline" to="/accounts">Update balances</Link>
            </p>
          )}
          {staleRates.length > 0 && (
            <p>
              FX rates older than {threshold} days: {staleRates.map(([c]) => c).join(', ')}. <Link className="underline" to="/fx">Update FX</Link>
            </p>
          )}
          {missingRates.length > 0 && <p>No FX rate for {missingRates.join(', ')}; those accounts are excluded.</p>}
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Kpi label="Net worth" value={<Money value={s.netWorth} />} {...(usd ? { sub: usd } : {})} />
        <Kpi label="Total assets" value={<Money value={s.assets} />} />
        <Kpi label="Total liabilities" value={<Money value={s.liabilities} />} />
        <Kpi label="Investable (cash + S&S)" value={<Money value={s.investable} />} />
        <Kpi label="Illiquid (pensions + property)" value={<Money value={s.illiquid} />} />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">By owner</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-600">
                <th className="py-1">Owner</th>
                <th className="py-1 text-right">Assets</th>
                <th className="py-1 text-right">Liabilities</th>
                <th className="py-1 text-right">Net worth</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {(['Hope', 'Vanessa', 'Joint'] as const).map((o) => (
                <tr key={o} className="border-t border-slate-100">
                  <td className="py-1">{o}</td>
                  <td className="py-1 text-right"><Money value={s.byOwner[o].assets} /></td>
                  <td className="py-1 text-right"><Money value={s.byOwner[o].liabilities} /></td>
                  <td className="py-1 text-right"><Money value={s.byOwner[o].netWorth} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card>
          <h2 className="mb-3 font-semibold">Assets and liabilities by type</h2>
          <div className="h-64" role="img" aria-label="Bar chart of balances by account type">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chart} margin={{ left: 8, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} />
                <YAxis tickFormatter={formatCompactGBP} width={56} />
                <Tooltip formatter={(v) => <Money value={Number(v)} />} />
                <Bar dataKey="value" fill="#0f172a" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>
    </div>
  )
}
