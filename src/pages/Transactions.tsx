import { AutoCategorise } from '@/components/AutoCategorise'
import { CardFeeds } from '@/components/CardFeeds'
import { PERIODS, periodRange, type Period } from '@/lib/date-range'
import { currentAssumptions, parseMonthConfig } from '@/lib/finance'
import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { Stat } from '@/components/ui/stat'
import { ChartCard, RankedBars } from '@/components/charts'
import { useState } from 'react'
import { format, formatDistanceToNow, parseISO } from 'date-fns'
import { useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  useAccounts,
  useAddRule,
  today,
  useAssumptionRows,
  useApplyRules,
  useCategories,
  useConnections,
  useMonzoProfiles,
  useConnectMonzo,
  useDeleteRule,
  useRules,
  useSetTxnCategory,
  useSyncMonzo,
  useTransactions,
  useUpdateRule,
  type TxnFilter,
} from '@/lib/data'
import type { RuleRow } from '@/lib/finance'
import { RuleSuggestions } from '@/components/RuleSuggestions'

import { Money } from '@/components/ui/money'

const TRANSFER = '__transfer__'

const monzoMessages: Record<string, string> = {
  invalid_state: 'That Monzo link expired or was already used. Start the connection again.',
  token_exchange_failed: 'Monzo did not accept the sign-in. Check the client id, secret and redirect URL, then try again.',
  could_not_store: 'Monzo accepted the sign-in but the tokens could not be stored. Try again.',
  missing_code: 'Monzo did not return a sign-in code. Try again.',
}

function RulesPanel({ rules, categories }: { rules: RuleRow[]; categories: { id: string; name: string }[] }) {
  const add = useAddRule()
  const update = useUpdateRule()
  const del = useDeleteRule()
  const apply = useApplyRules()
  const [field, setField] = useState<RuleRow['match_field']>('description')
  const [type, setType] = useState<RuleRow['match_type']>('contains')
  const [value, setValue] = useState('')
  const [target, setTarget] = useState('')
  const [priority, setPriority] = useState('100')
  const name = (id: string | null) => categories.find((c) => c.id === id)?.name ?? '—'
  const approved = rules.filter((r) => !r.is_suggestion)
  const canAdd = value.trim() !== '' && target !== '' && Number.isFinite(Number(priority))

  return (
    <Card>
      <details>
        <summary className="cursor-pointer font-semibold">
          Rules ({approved.length}
          {rules.length > approved.length ? `, ${rules.length - approved.length} suggested` : ''})
        </summary>
        <div className="mt-3 flex flex-col gap-3">
          <p className="text-sm text-slate-600">
            The first matching rule (lowest priority number first) categorises a new transaction. Suggestions come from changing a category by hand; they
            apply only once approved. Categorising never touches transactions you have already categorised.
          </p>
          <table className="w-full text-sm">
            <tbody>
              {rules.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="py-1 pr-2 tabular-nums text-slate-500">{r.priority}</td>
                  <td className="py-1 pr-2">
                    {r.match_field} {r.match_type.replace('_', ' ')} “{r.match_value}”
                  </td>
                  <td className="py-1 pr-2">→ {r.is_transfer ? 'Transfer (excluded)' : name(r.category_id)}</td>
                  <td className="py-1 text-right">
                    {r.is_suggestion && (
                      <Button size="sm" variant="outline" onClick={() => update.mutate({ id: r.id, is_suggestion: false })}>
                        Approve
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => del.mutate(r.id)}>
                      Delete
                    </Button>
                  </td>
                </tr>
              ))}
              {rules.length === 0 && (
                <tr>
                  <td className="py-2 text-slate-500">No rules yet.</td>
                </tr>
              )}
            </tbody>
          </table>
          <form
            className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6"
            onSubmit={(e) => {
              e.preventDefault()
              if (!canAdd) return
              add.mutate(
                {
                  match_field: field,
                  match_type: type,
                  match_value: value.trim(),
                  category_id: target === TRANSFER ? null : target,
                  is_transfer: target === TRANSFER,
                  priority: Number(priority),
                  is_suggestion: false,
                },
                { onSuccess: () => setValue('') },
              )
            }}
          >
            <Select aria-label="Match field" value={field} onChange={(e) => setField(e.target.value as RuleRow['match_field'])}>
              <option value="description">description</option>
              <option value="merchant">merchant</option>
              <option value="monzo_category">Monzo category</option>
            </Select>
            <Select aria-label="Match type" value={type} onChange={(e) => setType(e.target.value as RuleRow['match_type'])}>
              <option value="contains">contains</option>
              <option value="equals">equals</option>
              <option value="starts_with">starts with</option>
            </Select>
            <Input aria-label="Match text" placeholder="text to match" value={value} onChange={(e) => setValue(e.target.value)} />
            <Select aria-label="Category for this rule" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Category…</option>
              <option value={TRANSFER}>Transfer (excluded)</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Input aria-label="Priority" inputMode="numeric" value={priority} onChange={(e) => setPriority(e.target.value)} />
            <Button type="submit" disabled={!canAdd || add.isPending}>
              Add rule
            </Button>
          </form>
          <ErrorNote error={add.error ?? update.error ?? del.error ?? apply.error} />
          <div className="flex items-center gap-3">
            <Button variant="outline" disabled={apply.isPending || approved.length === 0} onClick={() => apply.mutate(approved)}>
              Apply rules to uncategorised
            </Button>
            {apply.isSuccess && <span role="status" className="text-sm text-green-800">{apply.data} categorised.</span>}
          </div>
        </div>
      </details>
    </Card>
  )
}

const TABS = [
  { key: 'list', label: 'Transactions' },
  { key: 'rules', label: 'Categorisation rules' },
  { key: 'bank', label: 'Monzo' },
  { key: 'cards', label: 'Cards' },
] as const

export function Transactions() {
  const [tab, setTab] = usePageTab(TABS)
  const [params, setParams] = useSearchParams()
  const [period, setPeriod] = useState<Period>('all')
  const [custom, setCustom] = useState({ from: '', to: '' })
  const assumptionRows = useAssumptionRows()
  const [accountId, setAccountId] = useState('')
  const [category, setCategory] = useState('')
  const [search, setSearch] = useState('')

  const monthConfig = parseMonthConfig(currentAssumptions(assumptionRows.data ?? [], today()).get('month_start_rules'))
  const range = periodRange(period, today(), monthConfig, custom)
  const shortDate = (d: string) => format(parseISO(d), 'd MMM yyyy')
  const filter: TxnFilter = {
    ...range,
    ...(accountId ? { accountId } : {}),
    ...(category ? { category } : {}),
    ...(search ? { search } : {}),
  }
  const txns = useTransactions(filter)
  const accounts = useAccounts()
  const categories = useCategories()
  const rules = useRules()
  const connections = useConnections()
  const setCat = useSetTxnCategory()
  const addRule = useAddRule()
  const connect = useConnectMonzo()
  const profiles = useMonzoProfiles()
  const sync = useSyncMonzo()

  const monzo = connections.data?.filter((c) => c.provider === 'monzo') ?? []
  const status = params.get('monzo')
  const accountName = (id: string) => accounts.data?.find((a) => a.id === id)?.name ?? '—'
  const error = txns.error ?? accounts.error ?? categories.error ?? rules.error ?? connections.error
  const cats = categories.data ?? []

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Transactions"
        description="Every bank and card line, the rules that categorise them, and the bank connection."
      />

      {status === 'connected' && (
        <Card className="border-green-300 bg-green-50 p-4 text-sm" role="status">
          Monzo connected. Open the Monzo app and approve access when it asks (a push notification), then press “Sync Monzo now” on the Monzo tab. Do it soon: Monzo only
          lets a new connection read your full history for the first five minutes after you approve; after that it can read the last 90 days only.
          <Button size="sm" variant="ghost" className="ml-2" onClick={() => setParams({})}>
            Dismiss
          </Button>
        </Card>
      )}
      {status === 'error' && (
        <Card className="border-red-300 bg-red-50 p-4 text-sm" role="alert">
          {monzoMessages[params.get('detail') ?? ''] ?? 'The Monzo connection did not complete.'}
          <Button size="sm" variant="ghost" className="ml-2" onClick={() => setParams({})}>
            Dismiss
          </Button>
        </Card>
      )}
      <PageTabs tabs={TABS} active={tab} onChange={setTab} label="Transaction views">
        {tab === 'list' && (
          <>
          <AutoCategorise rules={(rules.data ?? []) as RuleRow[]} categories={cats} />
          <Card className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-700">Dates</span>
              <Select
                aria-label="Dates"
                value={period}
                onChange={(e) => {
                  const next = e.target.value as Period
                  // A custom range starts from whatever was showing, so it only needs adjusting.
                  if (next === 'custom') setCustom({ from: range.from ?? '', to: range.to ?? '' })
                  setPeriod(next)
                }}
              >
                {PERIODS.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            {period === 'custom' && (
              <div className="grid grid-cols-2 gap-2 sm:col-span-1 lg:col-span-3 lg:max-w-md">
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-slate-700">From</span>
                  <Input type="date" aria-label="From date" value={custom.from} max={custom.to || undefined} onChange={(e) => setCustom({ ...custom, from: e.target.value })} />
                </label>
                <label className="flex flex-col gap-1 text-sm">
                  <span className="font-medium text-slate-700">To</span>
                  <Input type="date" aria-label="To date" value={custom.to} min={custom.from || undefined} onChange={(e) => setCustom({ ...custom, to: e.target.value })} />
                </label>
              </div>
            )}
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-700">Account</span>
              <Select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
                <option value="">All accounts</option>
                {(accounts.data ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-700">Category</span>
              <Select value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="">All</option>
                <option value="none">Uncategorised</option>
                <option value="transfer">Transfers (excluded)</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-medium text-slate-700">Search shop, description or note</span>
              <Input value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
          </Card>
          {(range.from || range.to) && (
            <p className="text-sm text-slate-500" role="status">
              Showing {range.from ? `from ${shortDate(range.from)}` : 'everything'}
              {range.to ? ` to ${shortDate(range.to)}` : ' onwards'}.
            </p>
          )}
          <ErrorNote error={error ?? setCat.error ?? addRule.error} />
          {(txns.data?.rows ?? []).length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Matching" value={txns.data!.rows.length} sub="transactions matching the filters" />
                <Stat label="Money in" value={<Money value={txns.data!.rows.filter((t) => !t.is_transfer && t.amount > 0).reduce((a, t) => a + t.amount, 0)} />} sub="transfers left out" />
                <Stat label="Money out" value={<Money value={-txns.data!.rows.filter((t) => !t.is_transfer && t.amount < 0).reduce((a, t) => a + t.amount, 0)} />} sub="transfers left out" />
                <Stat label="Uncategorised" value={txns.data!.rows.filter((t) => !t.category_id && !t.is_transfer).length} sub="not yet in the budget" />
              </div>
              <ChartCard title="Spending by category" subtitle="Money out among all matching transactions, in their own currency">
                <RankedBars
                  data={[
                    ...txns.data!.rows
                      .filter((t) => !t.is_transfer && t.amount < 0)
                      .reduce((m, t) => {
                        const name = cats.find((c) => c.id === t.category_id)?.name ?? 'Uncategorised'
                        return m.set(name, (m.get(name) ?? 0) - t.amount)
                      }, new Map<string, number>()),
                  ].map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))}
                  label="Spending by category"
                  valueLabel="Spending"
                  exact
                  limit={100}
                />
              </ChartCard>
            </>
          )}
          <Card className="overflow-x-auto">
            {txns.isLoading ? (
              <p>Loading…</p>
            ) : (txns.data?.rows ?? []).length === 0 ? (
              <p className="text-slate-600">No transactions{period !== 'all' || accountId || category || search ? ' match these filters' : ' yet. Connect Monzo to import them'}.</p>
            ) : (
              <table className="w-full min-w-[56rem] text-sm">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1 pr-2">Date</th>
                    <th className="py-1 pr-2">Description</th>
                    <th className="py-1 pr-2">Account</th>
                    <th className="py-1 pr-2 text-right">Amount</th>
                    <th className="py-1 pr-2">Category</th>
                    <th />
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {(txns.data?.rows ?? []).slice(0, txns.data?.limit).map((t) => (
                    <tr key={t.id} className="border-t border-slate-100">
                      <td className="py-1 pr-2">{t.date}</td>
                      <td className="py-1 pr-2">
                        {t.merchant_name ? (
                          <>
                            <span className="font-medium">
                              {t.merchant_emoji} {t.merchant_name}
                            </span>
                            <span className="block text-xs text-slate-500">{t.description}</span>
                          </>
                        ) : (
                          t.description
                        )}
                        {t.monzo_notes && <span className="block text-xs italic text-slate-600">Note: {t.monzo_notes}</span>}
                        {t.monzo_category && <span className="block text-xs text-slate-400">Monzo: {t.monzo_category.replaceAll('_', ' ')}</span>}
                      </td>
                      <td className="py-1 pr-2">{accountName(t.account_id)}</td>
                      <td className={`py-1 pr-2 text-right ${t.amount < 0 ? '' : 'text-green-800'}`}><Money value={t.amount} currency={t.currency.trim()} /></td>
                      <td className="py-1 pr-2">
                        <Select
                          aria-label={`Category for ${t.description ?? 'transaction'} on ${t.date}`}
                          className="h-8"
                          value={t.is_transfer ? TRANSFER : (t.category_id ?? '')}
                          onChange={(e) => {
                            const v = e.target.value
                            setCat.mutate({ id: t.id, category_id: v === '' || v === TRANSFER ? null : v, is_transfer: v === TRANSFER })
                          }}
                        >
                          <option value="">Uncategorised</option>
                          <option value={TRANSFER}>Transfer (excluded)</option>
                          {cats.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </Select>
                      </td>
                      <td className="py-1 text-right">
                        {(t.category_id || t.is_transfer) && t.description && (
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Suggest a rule for transactions like this (applies once you approve it)"
                            onClick={() =>
                              addRule.mutate({
                                match_field: 'description',
                                match_type: 'contains',
                                match_value: (t.merchant_name ?? t.description!).trim(),
                                category_id: t.is_transfer ? null : t.category_id,
                                is_transfer: t.is_transfer,
                                is_suggestion: true,
                              })
                            }
                          >
                            Suggest rule
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {txns.data && txns.data.rows.length > txns.data.limit && (
              <p className="mt-2 text-xs text-slate-500">Listing the latest {txns.data.limit} of {txns.data.rows.length}; the totals and chart cover all of them. Narrow the filters to list the rest.</p>
            )}
          </Card>
          </>
        )}
        {tab === 'rules' && (
          <>
          <RuleSuggestions rules={(rules.data ?? []) as RuleRow[]} categories={cats} />
          <RulesPanel rules={(rules.data ?? []) as RuleRow[]} categories={cats} />
          </>
        )}
        {tab === 'bank' && (
          <>
          <Card className="flex flex-col gap-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold">Monzo</h2>
              <div className="flex flex-wrap gap-2">
                {(profiles.data ?? []).length === 0 ? (
                  <Button variant="outline" onClick={() => connect.mutate(undefined)} disabled={connect.isPending}>
                    {monzo.length > 0 ? 'Reconnect Monzo' : 'Connect Monzo'}
                  </Button>
                ) : (
                  profiles.data!.map((p) => (
                    <Button key={p.id} variant="outline" onClick={() => connect.mutate(p.id)} disabled={connect.isPending}>
                      {monzo.some((m) => m.label === p.label) ? 'Reconnect' : 'Connect'} {p.label.replace('Monzo - ', 'Monzo: ')}
                    </Button>
                  ))
                )}
                <Button onClick={() => sync.mutate()} disabled={sync.isPending || monzo.length === 0}>
                  {sync.isPending ? 'Syncing…' : 'Sync Monzo now'}
                </Button>
              </div>
            </div>
            <ErrorNote error={connect.error ?? sync.error} />
            {sync.data && (
              <ul role="status">
                {sync.data.flatMap((r) => (r.notes ?? []).map((n) => <li key={`${r.connection}-${n}`} className="text-slate-600">{r.connection}: {n}</li>))}
                {sync.data.map((r) => (
                  <li key={r.connection} className={r.status === 'error' ? 'text-red-800' : r.status === 'partial' ? 'text-amber-900' : 'text-green-800'}>
                    {r.connection}: {r.status === 'error' ? `failed (${r.message})` : `${r.accounts ?? 0} accounts, ${r.transactions ?? 0} transactions read${r.message ? `. ${r.message}` : ''}`}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {monzo.length > 0 && (
            <Card className="p-4 text-sm">
              {monzo.map((c) => (
                <p key={c.id}>
                  <strong>{c.label}</strong>{' '}
                  <span className={`rounded px-1.5 py-0.5 text-xs ${c.status === 'active' ? 'bg-green-100 text-green-900' : 'bg-red-100 text-red-900'}`}>{c.status}</span>{' '}
                  {c.last_synced_at ? `synced ${formatDistanceToNow(new Date(c.last_synced_at), { addSuffix: true })}` : 'not synced yet'}
                  {c.last_error && <span className="ml-2 text-slate-700">{c.last_error}</span>}
                </p>
              ))}
            </Card>
          )}
          {monzo.length === 0 && <Card className="text-sm text-slate-500">No Monzo connection yet. Press Connect to add one.</Card>}
          </>
        )}
        {tab === 'cards' && <CardFeeds />}
      </PageTabs>
    </div>
  )
}
