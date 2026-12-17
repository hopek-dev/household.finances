import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Banknote, Home, Landmark, PiggyBank, TrendingUp, Wallet, type LucideIcon } from 'lucide-react'
import { ChartCard, RankedBars, Segmented, ShareBar } from '@/components/charts'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { BigAmount } from '@/components/BigAmount'
import { Stack, StackCard } from '@/components/StackCard'
import { typeBackground } from '@/lib/brand'
import { today, useAccounts, useAssumptions, useRates, useSnapshots } from '@/lib/data'
import { gbpToUsd, isStale, rateTable, summariseNetWorth, toBalances, valueAccounts, type AccountType } from '@/lib/finance'
import { Money } from '@/components/ui/money'
import { money } from '@/lib/money'

const ICONS: Record<string, LucideIcon> = { Cash: Banknote, Investments: TrendingUp, Pensions: PiggyBank, Property: Home, Liabilities: Landmark }

const typeLabels: Record<AccountType, string> = {
  cash: 'Cash',
  stocks_shares: 'Stocks & Shares',
  pension: 'Pensions',
  property: 'Primary home',
  other_property: 'Other property',
  liability: 'Liabilities',
}

/** The kinds of account, in the order they are read: what can be spent first, what is owed last. */
const GROUPS: { title: string; types: AccountType[] }[] = [
  { title: 'Cash', types: ['cash'] },
  { title: 'Investments', types: ['stocks_shares'] },
  { title: 'Pensions', types: ['pension'] },
  { title: 'Property', types: ['property', 'other_property'] },
  { title: 'Liabilities', types: ['liability'] },
]

/** One headline figure: swipe along them on a phone, side by side on a wide screen. */
function Headline({ label, icon: Icon, tint, gbp, usd }: { label: string; icon: LucideIcon; tint: string; gbp: ReactNode; usd: ReactNode }) {
  return (
    <li className="rise min-w-0 shrink-0 basis-[72%] snap-start rounded-3xl border border-white/8 bg-surface/90 p-4 shadow-lg shadow-black/20 sm:basis-[40%] lg:basis-auto">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-10 place-items-center rounded-full" style={{ background: `${tint}26`, color: tint }}>
          <Icon className="size-5" />
        </span>
        <p className="text-sm text-slate-500">{label}</p>
      </div>
      <p className="mt-3 text-[1.7rem] leading-none font-semibold tracking-tight">{gbp}</p>
      {usd && <p className="mt-1.5 text-xs text-slate-500">{usd}</p>}
    </li>
  )
}

export function Dashboard() {
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const { rates, error: ratesError, isLoading: ratesLoading } = useRates()
  const assumptions = useAssumptions()
  const [side, setSide] = useState<'assets' | 'debts'>('assets')
  const [highlight, setHighlight] = useState<string | null>(null)
  const [openGroup, setOpenGroup] = useState<string | null>(null)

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
  // Each figure also in dollars, at the rate in force.
  const usdOf = (gbp: typeof s.netWorth, plain = false) => (rates.USD ? <Money value={gbpToUsd(gbp, rates.USD.rate)} currency="USD" className={plain ? 'text-inherit' : undefined} /> : undefined)
  const groups = GROUPS.map((g) => {
    const list = active.filter((v) => g.types.includes(v.account.type)).sort((x, y) => (y.gbp?.toNumber() ?? 0) - (x.gbp?.toNumber() ?? 0))
    return { ...g, list, total: list.reduce((t, v) => t.plus(v.gbp ?? 0), money(0)), icon: ICONS[g.title] ?? Banknote }
  }).filter((g) => g.list.length > 0)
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

      <section aria-label="Net worth" className="rise relative overflow-hidden rounded-[2rem] p-6 shadow-xl shadow-blue-950/40 sm:p-8" style={{ background: 'linear-gradient(135deg, #2f6fe4 0%, #5b3fd1 100%)' }}>
        <div aria-hidden className="absolute -top-16 -right-10 size-56 rounded-full bg-white/10 blur-2xl" />
        <p className="relative text-sm font-medium text-white/75">Net worth</p>
        <p className="relative mt-1 text-[2.6rem] leading-tight font-semibold tracking-tight text-white sm:text-6xl">
          <BigAmount value={s.netWorth} negativeClass="text-red-200" />
        </p>
        {rates.USD && (
          <p className="relative mt-1 text-base text-white/75">
            <Money value={gbpToUsd(s.netWorth, rates.USD.rate)} currency="USD" className="text-white/75" />
          </p>
        )}
      </section>

      <ul aria-label="Headline figures" className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:grid lg:grid-cols-4 lg:overflow-visible [&::-webkit-scrollbar]:hidden">
        <Headline label="Total assets" icon={Wallet} tint="#4ade80" gbp={<Money value={s.assets} />} usd={usdOf(s.assets)} />
        <Headline label="Total liabilities" icon={Landmark} tint="#fb8686" gbp={<Money value={s.liabilities} />} usd={usdOf(s.liabilities)} />
        <Headline label="Investable (cash + S&S)" icon={TrendingUp} tint="#7aa7ff" gbp={<Money value={s.investable} />} usd={usdOf(s.investable)} />
        <Headline label="Illiquid (pensions + property)" icon={PiggyBank} tint="#b49cff" gbp={<Money value={s.illiquid} />} usd={usdOf(s.illiquid)} />
      </ul>

      <section aria-label="Your accounts" className="flex flex-col gap-3">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-base font-semibold">Your accounts</h2>
          <Link className="text-sm text-blue-400 underline-offset-2 hover:underline" to="/accounts">
            All accounts
          </Link>
        </div>
        <Stack label="Accounts by kind">
          {groups.map((g, i) => (
            <StackCard
              key={g.title}
              id={`group-${g.title}`}
              index={i}
              last={i === groups.length - 1}
              brand={{ background: typeBackground(g.types[0]!), dark: false, mark: g.title.slice(0, 2).toUpperCase() }}
              badge={<g.icon aria-hidden className="size-5" />}
              title={g.title}
              subtitle={`${g.list.length} account${g.list.length === 1 ? '' : 's'}`}
              amount={g.total}
              note={usdOf(g.total, true)}
              open={openGroup === g.title}
              onToggle={() => setOpenGroup(openGroup === g.title ? null : g.title)}
            >
              <ul className="divide-y divide-white/8 text-sm">
                {g.list.map((v) => (
                  <li key={v.account.id} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0 truncate">{v.account.name}</span>
                    <span className="shrink-0 tabular-nums">{v.gbp ? <Money value={v.gbp} /> : '—'}</span>
                  </li>
                ))}
              </ul>
              <Link className="mt-3 inline-block text-sm text-blue-400 underline-offset-2 hover:underline" to="/accounts">
                Open {g.title.toLowerCase()} on the Accounts page
              </Link>
            </StackCard>
          ))}
        </Stack>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <ChartCard title="Asset mix" subtitle="What the assets are made of">
          <ShareBar data={mix} label="Asset mix" active={highlight} onActive={setHighlight} />
        </ChartCard>


        <ChartCard
          title={side === 'assets' ? 'Largest assets' : 'Debts'}
          subtitle="By account"
          actions={<Segmented label="Show assets or debts" value={side} options={[['assets', 'Assets'], ['debts', 'Debts']]} onChange={setSide} />}
        >
          <RankedBars data={byAccount} label={side === 'assets' ? 'Assets by account' : 'Debts by account'} valueLabel="Balance" limit={8} />
        </ChartCard>

      </div>
    </div>
  )
}
