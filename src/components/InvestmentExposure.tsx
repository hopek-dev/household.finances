import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AssetClassExposure } from '@/components/AssetClassExposure'
import { ChartCard, RankedBars, Segmented, ShareBar } from '@/components/charts'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { Money, Percent } from '@/components/ui/money'
import { Landmark, PieChart, TrendingUp } from 'lucide-react'
import { Hero, Stat, StatStrip } from '@/components/ui/stat'
import { useAccounts, useRates, useSnapshots } from '@/lib/data'
import { exposures, totalBy, valueAccounts, type ExposureOptions } from '@/lib/finance'

type View = 'assetClass' | 'owner' | 'currency'
const VIEWS: [View, string][] = [
  ['assetClass', 'Account type'],
  ['owner', 'Owner'],
  ['currency', 'Currency'],
]

/** Everything invested, wherever it is held: totals, how it is split, and the holdings outside Trading 212. */
/** `overview` shows totals and charts; `holdings` shows each holding, its split and its value. */
export function InvestmentExposure({ unrealised, view: part }: { unrealised: number | null; view: 'overview' | 'holdings' }) {
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const { rates, isLoading: ratesLoading, error: ratesError } = useRates()
  const [view, setView] = useState<View>('assetClass')
  const [include, setInclude] = useState<ExposureOptions>({ pensions: true, property: true, cash: false })
  const [active, setActive] = useState<string | null>(null)

  const error = accounts.error ?? snapshots.error ?? ratesError
  if (error) return <ErrorNote error={error} />
  if (accounts.isLoading || snapshots.isLoading || ratesLoading) return <p>Loading…</p>

  const valued = valueAccounts(accounts.data ?? [], snapshots.data ?? [], rates)
  const rows = exposures(valued, include)
  const total = rows.reduce((a, r) => a + r.gbp, 0)
  const sum = (match: (c: string) => boolean) => rows.filter((r) => match(r.assetClass)).reduce((a, r) => a + r.gbp, 0)
  const other = exposures(valued, { pensions: true, property: true, cash: false }).filter((r) => r.assetClass !== 'Trading 212')
  const parts = totalBy(rows, view)
  const biggest = totalBy(rows, 'name')[0]

  return (
    <>
      {part === 'overview' ? (
        <>
          <Hero tone="green" label="Total exposure" amount={total} sub={`${rows.length} account${rows.length === 1 ? '' : 's'}`} />
          <StatStrip columns={3}>
            <Stat icon={TrendingUp} tint="#7aa7ff" label="Trading 212" value={<Money value={sum((c) => c === 'Trading 212')} />} sub={unrealised === null ? 'no positions yet' : <>unrealised <Money value={unrealised} /></>} />
            <Stat icon={Landmark} tint="#b49cff" label="Held elsewhere" value={<Money value={sum((c) => c !== 'Trading 212')} />} sub="outside Trading 212" />
            <Stat icon={PieChart} tint="#fbbf24" label="Largest single holding" value={biggest ? <Percent value={total === 0 ? 0 : biggest.value / total} /> : 'â€”'} sub={biggest?.name} />
          </StatStrip>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <ChartCard title="Where it is held" subtitle="Share of the total in pounds at today's rates" actions={<Segmented label="Split exposure by" value={view} options={VIEWS} onChange={setView} />}>
              <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                {(
                  [
                    ['pensions', 'Pensions'],
                    ['property', 'Other property'],
                    ['cash', 'Cash'],
                  ] as const
                ).map(([key, text]) => (
                  <label key={key} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={include[key]} onChange={(e) => setInclude({ ...include, [key]: e.target.checked })} />
                    Include {text.toLowerCase()}
                  </label>
                ))}
              </div>
              {parts.length > 0 ? <ShareBar data={parts} label="Investment exposure" active={active} onActive={setActive} /> : <p className="text-sm text-slate-500">No valued investments yet.</p>}
            </ChartCard>

            <ChartCard title="By account" subtitle="Largest first; hover a bar for the exact figure">
              <RankedBars data={totalBy(rows, 'name')} label="Investments by account" />
            </ChartCard>
          </div>
        </>
      ) : (
        <>
          <AssetClassExposure rows={rows} valued={valued} />
          <Card>
            <h2 className="mb-1 text-base font-semibold">Other investments</h2>
            <p className="mb-3 text-xs text-slate-500">
              Everything outside Trading 212. Values are the latest balances on the{' '}
              <Link className="underline" to="/accounts">
                Accounts
              </Link>{' '}
              page.
            </p>
            {other.length === 0 ? (
              <p className="text-sm text-slate-500">None recorded.</p>
            ) : (
              <table className="w-full text-sm" aria-label="Other investments">
                <thead>
                  <tr className="text-left">
                    <th className="py-2">Account</th>
                    <th className="py-2">Type</th>
                    <th className="py-2">Owner</th>
                    <th className="py-2">Currency</th>
                    <th className="py-2 text-right">Value (£)</th>
                    <th className="py-2 pl-4">As of</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {[...other]
                    .sort((a, b) => b.gbp - a.gbp)
                    .map((r) => (
                      <tr key={r.id} className="border-t border-slate-100">
                        <td className="py-2 font-medium">{r.name}</td>
                        <td className="py-2">{r.assetClass}</td>
                        <td className="py-2">{r.owner}</td>
                        <td className="py-2">{r.currency}</td>
                        <td className="py-2 text-right">
                          <Money value={r.gbp} />
                        </td>
                        <td className="py-2 pl-4 text-slate-500">{r.asOf ?? 'never'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </Card>
        </>
      )}
    </>
  )
}
