import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { format, formatDistanceToNow } from 'date-fns'
import { InvestmentExposure } from '@/components/InvestmentExposure'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { useAccounts, useConnections, usePositions, useSyncT212 } from '@/lib/data'
import { money } from '@/lib/money'
import { Money, Percent } from '@/components/ui/money'

const statusStyle = { active: 'bg-green-100 text-green-900', error: 'bg-red-100 text-red-900', disabled: 'bg-slate-100 text-slate-700' } as const

const TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'holdings', label: 'Holdings' },
  { key: 't212', label: 'Trading 212' },
] as const

export function Investments() {
  const [tab, setTab] = usePageTab(TABS)
  const connections = useConnections()
  const positions = usePositions()
  const accounts = useAccounts()
  const sync = useSyncT212()

  const error = connections.error ?? positions.error ?? accounts.error
  if (connections.isLoading || positions.isLoading || accounts.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const conns = (connections.data ?? []).filter((c) => c.provider === 'trading212')
  const accountName = (id: string | null) => accounts.data?.find((a) => a.id === id)?.name ?? 'Unlinked'
  const byAccount = new Map<string, NonNullable<typeof positions.data>>()
  for (const p of positions.data ?? []) byAccount.set(p.account_id ?? '', [...(byAccount.get(p.account_id ?? '') ?? []), p])

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Investments"
        description="Everything invested, wherever it is held, and what it is really exposed to."
        actions={
          <Button onClick={() => sync.mutate()} disabled={sync.isPending || conns.length === 0}>
            {sync.isPending ? 'Syncing…' : 'Sync Trading 212 now'}
          </Button>
        }
      />
      <PageTabs tabs={TABS} active={tab} onChange={setTab} label="Investment views">
        {tab === 'overview' && (
          <>
          <InvestmentExposure view="overview" unrealised={(positions.data ?? []).length === 0 ? null : (positions.data ?? []).reduce((a, p) => a.plus(p.unrealized_pl ?? 0), money(0)).toNumber()} />
          </>
        )}
        {tab === 'holdings' && (
          <>
          <InvestmentExposure view="holdings" unrealised={(positions.data ?? []).length === 0 ? null : (positions.data ?? []).reduce((a, p) => a.plus(p.unrealized_pl ?? 0), money(0)).toNumber()} />
          </>
        )}
        {tab === 't212' && (
          <>
          <ErrorNote error={sync.error} />
          {sync.data && sync.data.length > 0 && (
            <ul className="text-sm" role="status">
              {sync.data.map((r) => (
                <li key={r.connection} className={r.status === 'error' ? 'text-red-800' : r.status === 'partial' ? 'text-amber-900' : 'text-green-800'}>
                  {r.connection}: {r.status === 'error' ? `failed (${r.message})` : `${r.positions ?? 0} positions synced${r.message ? `. ${r.message}` : ''}`}
                </li>
              ))}
            </ul>
          )}

          <Card className="overflow-x-auto">
            <h2 className="mb-2 font-semibold">Trading 212 connections</h2>
            {conns.length === 0 ? (
              <p className="text-sm text-slate-600">
                No connection yet. Credentials are stored from your own machine so they never touch the browser: see “Connect Trading 212” in the
                README.
              </p>
            ) : (
              <table className="w-full min-w-[40rem] text-sm">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1">Connection</th>
                    <th className="py-1">Account</th>
                    <th className="py-1">Status</th>
                    <th className="py-1">Last synced</th>
                  </tr>
                </thead>
                <tbody>
                  {conns.map((c) => (
                    <tr key={c.id} className="border-t border-slate-100 align-top">
                      <td className="py-1">
                        {c.label} <span className="text-xs text-slate-500">({c.environment})</span>
                      </td>
                      <td className="py-1">{accountName(c.account_id)}</td>
                      <td className="py-1">
                        <span className={`rounded px-1.5 py-0.5 text-xs ${statusStyle[c.status as keyof typeof statusStyle]}`}>{c.status}</span>
                        {c.last_error && <p className="mt-1 text-xs text-slate-700">{c.last_error}</p>}
                      </td>
                      <td className="py-1">
                        {c.last_synced_at ? (
                          <time dateTime={c.last_synced_at} title={format(new Date(c.last_synced_at), 'dd MMM yyyy HH:mm')}>
                            {formatDistanceToNow(new Date(c.last_synced_at), { addSuffix: true })}
                          </time>
                        ) : (
                          'never'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          {[...byAccount.entries()].map(([accountId, rows]) => {
            const ccy = rows[0]?.wallet_currency?.trim() ?? 'GBP'
            const value = rows.reduce((a, p) => a.plus(p.current_value ?? 0), money(0))
            const cost = rows.reduce((a, p) => a.plus(p.total_cost ?? 0), money(0))
            const pl = value.minus(cost)
            return (
              <Card key={accountId} className="overflow-x-auto">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-semibold">{accountName(accountId || null)}</h2>
                  <p className="text-sm tabular-nums text-slate-700">
                    <Money value={value} currency={ccy} /> invested value · <Money value={pl} currency={ccy} /> ({cost.isZero() ? '—' : <Percent value={pl.div(cost)} />})
                  </p>
                </div>
                <table className="w-full min-w-[48rem] text-sm">
                  <thead>
                    <tr className="text-left text-slate-600">
                      <th className="py-1">Holding</th>
                      <th className="py-1 text-right">Quantity</th>
                      <th className="py-1 text-right">Avg price</th>
                      <th className="py-1 text-right">Price</th>
                      <th className="py-1 text-right">Value</th>
                      <th className="py-1 text-right">P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="tabular-nums">
                    {rows.map((p) => {
                      const ic = p.instrument_currency?.trim() ?? ccy
                      const ppl = money(p.unrealized_pl ?? 0)
                      return (
                        <tr key={p.id} className="border-t border-slate-100">
                          <td className="py-1">
                            <span className="font-medium">{p.name ?? p.ticker}</span>
                            <span className="ml-2 text-xs text-slate-500">{p.ticker}</span>
                          </td>
                          <td className="py-1 text-right">{money(p.quantity).toSignificantDigits(8).toString()}</td>
                          <td className="py-1 text-right">{p.average_price_paid === null ? '—' : <Money value={p.average_price_paid} currency={ic} />}</td>
                          <td className="py-1 text-right">{p.current_price === null ? '—' : <Money value={p.current_price} currency={ic} />}</td>
                          <td className="py-1 text-right">{p.current_value === null ? '—' : <Money value={p.current_value} currency={p.wallet_currency?.trim() ?? ccy} />}</td>
                          <td className={`py-1 text-right ${ppl.gt(0) ? 'text-green-800' : ''}`}>
                            <Money value={ppl} currency={p.wallet_currency?.trim() ?? ccy} />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </Card>
            )
          })}

          {conns.length > 0 && (positions.data ?? []).length === 0 && <Card className="text-sm text-slate-600">No positions yet. Run a sync.</Card>}
          <p className="text-xs text-slate-500">
            Prices are as of the last sync (every six hours, or on demand). Manual holdings such as the CFD account and MTN shares are on the Accounts page.
          </p>
          </>
        )}
      </PageTabs>
    </div>
  )
}
