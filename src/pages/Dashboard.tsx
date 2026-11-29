import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Landmark, PiggyBank, TrendingUp, Wallet, Banknote } from 'lucide-react'
import { ChartCard, Columns, RankedBars, Segmented, ShareBar } from '@/components/charts'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { Stat } from '@/components/ui/stat'
import { today, useAccounts, useAssumptions, useRates, useSnapshots } from '@/lib/data'
import { gbpToUsd, isStale, rateTable, summariseNetWorth, toBalances, valueAccounts, type AccountType } from '@/lib/finance'
import { Money } from '@/components/ui/money'

const typeLabels: Record<AccountType, string> = {
  cash: 'Cash',
  stocks_shares: 'Stocks & Shares',
  pension: 'Pensions',
  property: 'Primary home',
  other_property: 'Other property',
  liability: 'Liabilities',
}
const OWNERS = ['Hope', 'Vanessa', 'Joint'] as const

export function Dashboard() {
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const { rates, error: ratesError, isLoading: ratesLoading } = useRates()
  const assumptions = useAssumptions()
  const [side, setSide] = useState<'assets' | 'debts'>('assets')
  const [highlight, setHighlight] = useState<string | null>(null)

  const error = accounts.error ?? snapshots.error ?? ratesError ?? assumptions.error
  if (accounts.isLoading || snapshots.isLoading || ratesLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const valued = valueAccounts(accounts.data ?? [], snapshots.data ?? [], rates)
  const active = valued.filter((v) => v.account.is_active)
  if (active.length === 0) {
    return (
      <Card>
        <h1>Dashboard</h1>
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

  const mix = (['property', 'pension', 'stocks_shares', 'cash', 'other_property'] as AccountType[])
    .map((t) => ({ name: typeLabels[t], value: s.byType[t].toDecimalPlaces(0).toNumber() }))
    .sort((a, b) => b.value - a.value)
  const byAccount = active
    .filter((v) => v.gbp !== null && (v.account.type === 'liability') === (side === 'debts'))
    .map((v) => ({ name: v.account.name, value: v.gbp!.toDecimalPlaces(0).toNumber() }))
  const owners = OWNERS.map((o) => ({
    owner: o,
    assets: s.byOwner[o].assets.toDecimalPlaces(0).toNumber(),
    liabilities: s.byOwner[o].liabilities.toDecimalPlaces(0).toNumber(),
  }))

  return (
    <div className="flex flex-col gap-4">
      <h1>Dashboard</h1>

      {(staleAccounts.length > 0 || missingRates.length > 0 || staleRates.length > 0) && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-sm sm:p-4" role="status">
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
        <Stat className="col-span-2 border-0 bg-linear-to-br from-blue-700 to-slate-900 text-white lg:col-span-1 [&_p]:text-white/80 [&_p:nth-of-type(2)]:text-white" label="Net worth" value={<Money value={s.netWorth} className={s.netWorth.isNegative() ? 'text-red-300' : 'text-white'} />} {...(usd ? { sub: usd } : {})} />
        <Stat label="Total assets" icon={Wallet} value={<Money value={s.assets} />} />
        <Stat label="Total liabilities" icon={Landmark} value={<Money value={s.liabilities} />} />
        <Stat label="Investable (cash + S&S)" icon={TrendingUp} value={<Money value={s.investable} />} />
        <Stat label="Illiquid (pensions + property)" icon={PiggyBank} value={<Money value={s.illiquid} />} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard title="Asset mix" subtitle="What the assets are made of">
          <ShareBar data={mix} label="Asset mix" active={highlight} onActive={setHighlight} />
        </ChartCard>

        <ChartCard title="Assets and liabilities by owner" subtitle="Pounds at today's rates">
          <Columns data={owners} x="owner" series={[{ key: 'assets', name: 'Assets' }, { key: 'liabilities', name: 'Liabilities' }]} label="Column chart of assets and liabilities by owner" />
        </ChartCard>

        <ChartCard
          title={side === 'assets' ? 'Largest assets' : 'Debts'}
          subtitle="By account"
          actions={<Segmented label="Show assets or debts" value={side} options={[['assets', 'Assets'], ['debts', 'Debts']]} onChange={setSide} />}
        >
          <RankedBars data={byAccount} label={side === 'assets' ? 'Assets by account' : 'Debts by account'} valueLabel="Balance" limit={8} />
        </ChartCard>

        <ChartCard title="By owner" subtitle="Net worth is assets less liabilities" actions={<Banknote aria-hidden className="size-4 text-slate-400" />}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th className="py-2">Owner</th>
                <th className="py-2 text-right">Assets</th>
                <th className="py-2 text-right">Liabilities</th>
                <th className="py-2 text-right">Net worth</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {OWNERS.map((o) => (
                <tr key={o} className="border-t border-slate-100">
                  <td className="py-2 font-medium">{o}</td>
                  <td className="py-2 text-right"><Money value={s.byOwner[o].assets} /></td>
                  <td className="py-2 text-right"><Money value={s.byOwner[o].liabilities} /></td>
                  <td className="py-2 text-right font-semibold"><Money value={s.byOwner[o].netWorth} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </ChartCard>
      </div>
    </div>
  )
}
