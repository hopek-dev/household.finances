import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Banknote, Home, Landmark, PiggyBank, TrendingUp, type LucideIcon } from 'lucide-react'
import { DeleteAccount } from '@/components/DeleteAccount'
import { Providers } from '@/components/Providers'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableText } from '@/components/ui/editable'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Money } from '@/components/ui/money'
import { Stat } from '@/components/ui/stat'
import {
  today,
  useAccounts,
  useAddAccount,
  useAssumptions,
  usePensionPots,
  useProviders,
  useRates,
  useRecordBalance,
  useSetAccountActive,
  useSnapshots,
  useUpdateAccount,
} from '@/lib/data'
import { API_SOURCES, isStale, valueAccounts, type AccountType, type ValuedAccount } from '@/lib/finance'
import { money } from '@/lib/money'

const typeLabels = {
  cash: 'Cash',
  stocks_shares: 'Stocks & Shares',
  pension: 'Pension',
  property: 'Primary home',
  other_property: 'Other property',
  liability: 'Liability',
} as const

/** The page's sections, in the order they are read: what can be spent first, what is owed last. */
const GROUPS: { title: string; types: AccountType[]; icon: LucideIcon }[] = [
  { title: 'Cash', types: ['cash'], icon: Banknote },
  { title: 'Investments', types: ['stocks_shares'], icon: TrendingUp },
  { title: 'Pensions', types: ['pension'], icon: PiggyBank },
  { title: 'Property', types: ['property', 'other_property'], icon: Home },
  { title: 'Liabilities', types: ['liability'], icon: Landmark },
]
/** Parts of the app look these up by name. */
const FIXED = ['Mortgage', 'Hope Student Loan', 'Vanessa Student Loan']

const accountSchema = z.object({
  name: z.string().trim().min(1, 'Name is required'),
  owner: z.enum(['Hope', 'Vanessa', 'Joint']),
  type: z.enum(['cash', 'stocks_shares', 'pension', 'property', 'other_property', 'liability']),
  currency: z
    .string()
    .trim()
    .length(3, 'Use a 3-letter currency code')
    .transform((c) => c.toUpperCase()),
  provider: z.string().trim().optional(),
})
type AccountForm = z.input<typeof accountSchema>

function AddAccount({ onDone, knownCurrencies }: { onDone: () => void; knownCurrencies: string[] }) {
  const add = useAddAccount()
  const providers = useProviders()
  const form = useForm<AccountForm>({ resolver: zodResolver(accountSchema), defaultValues: { owner: 'Joint', type: 'cash', currency: 'GBP' } })
  const { errors } = form.formState
  return (
    <Card>
      <h2 className="mb-3 text-base font-semibold">New account</h2>
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        onSubmit={form.handleSubmit(async (raw) => {
          const v = accountSchema.parse(raw)
          if (!knownCurrencies.includes(v.currency)) {
            form.setError('currency', { message: `Add an FX rate for ${v.currency} first` })
            return
          }
          await add.mutateAsync({ name: v.name, owner: v.owner, type: v.type, currency: v.currency, provider: v.provider || null })
          onDone()
        })}
      >
        <Field label="Name" error={errors.name?.message}>
          <Input {...form.register('name')} />
        </Field>
        <Field label="Owner">
          <Select {...form.register('owner')}>
            {['Hope', 'Vanessa', 'Joint'].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="Type">
          <Select {...form.register('type')}>
            {Object.entries(typeLabels).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Currency" error={errors.currency?.message}>
          <Input {...form.register('currency')} maxLength={3} />
        </Field>
        <Field label="Provider (optional; manage the list below)">
          <Select {...form.register('provider')}>
            <option value="">—</option>
            {providers.names.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </Select>
        </Field>
        <div className="flex items-end gap-2">
          <Button type="submit" disabled={add.isPending}>
            Add account
          </Button>
          <Button type="button" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        </div>
        <div className="sm:col-span-2 lg:col-span-3">
          <ErrorNote error={add.error} />
        </div>
      </form>
    </Card>
  )
}

/**
 * One account: its name and who holds it on the left, what it is worth on the right, and the one routine action
 * (recording a new balance). Changing or removing it sits behind "Edit".
 */
function AccountItem({ v, stale, fromLedger, potProvider }: { v: ValuedAccount; stale: boolean; fromLedger: boolean; potProvider: string | null }) {
  const [value, setValue] = useState('')
  const [editing, setEditing] = useState(false)
  const record = useRecordBalance()
  const setActive = useSetAccountActive()
  const edit = useUpdateAccount()
  const providers = useProviders()
  const a = v.account
  const api = a.source ? API_SOURCES[a.source] : undefined
  const fixed = FIXED.includes(a.name)
  const provider = a.provider ?? potProvider
  const foreign = a.currency.trim() !== 'GBP'
  const parsed = Number(value)
  const valid = value.trim() !== '' && Number.isFinite(parsed)

  return (
    <li aria-label={a.name} className="py-3">
      <div className="grid items-center gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_11rem_16rem_auto]">
        <div className="min-w-0">
          <p className="truncate font-semibold text-slate-900">{a.name}</p>
          <p className="truncate text-xs text-slate-500">{[a.owner, typeLabels[a.type], provider].filter(Boolean).join(' · ')}</p>
        </div>

        <div className="sm:text-right">
          <p className="text-base font-semibold tabular-nums">{v.gbp ? <Money value={v.gbp} /> : '—'}</p>
          <p className="text-xs text-slate-500">
            {foreign && v.native && (
              <>
                <Money value={v.native} currency={a.currency.trim()} /> ·{' '}
              </>
            )}
            {v.asOf ?? 'no balance yet'}
            {a.is_active && stale && <span className="ml-1 rounded bg-amber-100 px-1 text-amber-900">stale</span>}
          </p>
        </div>

        <div className="min-w-0 text-xs text-slate-500 lg:text-right">
          {fromLedger ? (
            <>
              From the loan ledger:{' '}
              <Link className="underline" to="/student-loans?tab=upload">
                upload statements
              </Link>
            </>
          ) : api ? (
            <>
              From {api.name} only:{' '}
              <Link className="underline" to={api.page}>
                {v.native ? 'sync' : 'connect and sync'}
              </Link>
            </>
          ) : a.is_active ? (
            <form
              className="flex items-center gap-2 lg:justify-end"
              onSubmit={(e) => {
                e.preventDefault()
                if (!v.rate || !valid) return
                record.mutate({ account_id: a.id, native_value: parsed, fx_rate_to_gbp: v.rate.rate.toNumber() }, { onSuccess: () => setValue('') })
              }}
            >
              <Input
                aria-label={`New balance for ${a.name}`}
                className="h-9 w-40"
                inputMode="decimal"
                placeholder={`New balance (${a.currency.trim()})`}
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
              <Button size="sm" variant="outline" type="submit" disabled={!valid || !v.rate || record.isPending}>
                Save
              </Button>
            </form>
          ) : null}
          <ErrorNote error={record.error} />
        </div>

        <div className="sm:justify-self-end">
          <Button size="sm" variant="ghost" aria-expanded={editing} aria-label={`Edit ${a.name}`} onClick={() => setEditing(!editing)}>
            {editing ? 'Done' : 'Edit'}
          </Button>
        </div>
      </div>

      {editing && (
        <div className="mt-3 rounded-xl bg-slate-50 p-3">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Name">
              {fixed ? (
                <p className="py-2 text-slate-600">{a.name} (the app finds it by this name)</p>
              ) : (
                <EditableText label={`Name of ${a.name}`} value={a.name} className="w-full" onSave={(n) => n !== '' && edit.mutate({ id: a.id, name: n })} />
              )}
            </Field>
            <Field label="Owner">
              <Select aria-label={`Owner of ${a.name}`} value={a.owner} disabled={edit.isPending} onChange={(e) => edit.mutate({ id: a.id, owner: e.target.value as 'Hope' })}>
                {['Hope', 'Vanessa', 'Joint'].map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Select>
            </Field>
            <Field label="Type">
              {fixed || fromLedger || api ? (
                <p className="py-2 text-slate-600">{typeLabels[a.type]}</p>
              ) : (
                <Select aria-label={`Type of ${a.name}`} value={a.type} disabled={edit.isPending} onChange={(e) => edit.mutate({ id: a.id, type: e.target.value as 'cash' })}>
                  {Object.entries(typeLabels).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Provider">
              <Select aria-label={`Provider of ${a.name}`} value={provider ?? ''} disabled={edit.isPending} onChange={(e) => edit.mutate({ id: a.id, provider: e.target.value || null })}>
                <option value="">—</option>
                {providers.names.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            </Field>
          </div>
          <ErrorNote error={edit.error ?? setActive.error} />
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-3">
            {(fixed || fromLedger) && <span className="mr-auto text-xs text-slate-500">The app needs this account, so it cannot be deleted.</span>}
            <Button size="sm" variant="outline" onClick={() => setActive.mutate({ id: a.id, is_active: !a.is_active })}>
              {a.is_active ? 'Archive' : 'Restore'}
            </Button>
            {!fixed && !fromLedger && <DeleteAccount id={a.id} name={a.name} source={a.source} />}
          </div>
        </div>
      )}
    </li>
  )
}

export function Accounts() {
  const [adding, setAdding] = useState(false)
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const pots = usePensionPots()
  const { rates, isLoading: ratesLoading, error: ratesError } = useRates()
  const assumptions = useAssumptions()

  const error = accounts.error ?? snapshots.error ?? ratesError
  if (accounts.isLoading || snapshots.isLoading || ratesLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />

  const threshold = Number(assumptions.data?.get('stale_balance_days')?.value_numeric ?? 30)
  const valued = valueAccounts(accounts.data ?? [], snapshots.data ?? [], rates)
  const live = valued.filter((v) => v.account.is_active)
  const archived = valued.filter((v) => !v.account.is_active)
  // After a live Monzo sync, the workbook's placeholder cash accounts (source monzo, no linked account) double count.
  const accs = accounts.data ?? []
  const liveMonzo = accs.some((a) => a.source === 'monzo' && a.external_account_id)
  const placeholders = accs.filter((a) => a.is_active && a.source === 'monzo' && !a.external_account_id && a.type === 'cash')
  const noRate = live.filter((v) => !v.rate).map((v) => v.account.currency)

  const sum = (list: ValuedAccount[]) => list.reduce((total, v) => total.plus(v.gbp ?? 0), money(0))
  const assets = sum(live.filter((v) => v.account.type !== 'liability'))
  const debts = sum(live.filter((v) => v.account.type === 'liability'))

  const item = (v: ValuedAccount) => (
    <AccountItem
      key={v.account.id}
      v={v}
      stale={isStale(v.asOf, today(), threshold)}
      fromLedger={snapshots.fromLedger.has(v.account.id)}
      potProvider={pots.data?.find((p) => p.account_id === v.account.id)?.provider ?? null}
    />
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1>Accounts</h1>
        {!adding && <Button onClick={() => setAdding(true)}>Add account</Button>}
      </div>
      {liveMonzo && placeholders.length > 0 && (
        <Card className="border-amber-300 bg-amber-50 p-4 text-sm" role="status">
          Monzo is now syncing live accounts, so these placeholder cash accounts are no longer needed. They no longer count (only synced balances do); archive them once you have checked the live
          balances: <strong>{placeholders.map((a) => a.name).join(', ')}</strong>.
        </Card>
      )}
      {adding && <AddAccount knownCurrencies={Object.keys(rates)} onDone={() => setAdding(false)} />}
      {noRate.length > 0 && <ErrorNote error={new Error(`No FX rate for ${[...new Set(noRate)].join(', ')}. Add one on the FX page to value these accounts.`)} />}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label="Assets" value={<Money value={assets} />} />
        <Stat label="Liabilities" value={<Money value={debts} />} />
        <Stat className="col-span-2 sm:col-span-1" label="Net worth" value={<Money value={assets.minus(debts)} />} />
      </div>

      {valued.length === 0 && <Card className="text-slate-600">No accounts yet.</Card>}

      {GROUPS.map(({ title, types, icon: Icon }) => {
        const list = live.filter((v) => types.includes(v.account.type)).sort((x, y) => (y.gbp?.toNumber() ?? 0) - (x.gbp?.toNumber() ?? 0))
        if (list.length === 0) return null
        return (
          <Card key={title} className="p-0 sm:p-0">
            <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
              <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide">
                <Icon aria-hidden className="size-4 text-blue-600" />
                {title}
                <span className="rounded-full bg-slate-200 px-2 text-xs font-medium text-slate-600">{list.length}</span>
              </h2>
              <p className="text-base font-semibold tabular-nums">
                <Money value={sum(list)} />
              </p>
            </header>
            <ul className="divide-y divide-slate-100 px-4 text-sm sm:px-6">{list.map(item)}</ul>
          </Card>
        )
      })}

      {archived.length > 0 && (
        <Card>
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-slate-600">Archived accounts ({archived.length})</summary>
            <ul className="mt-2 divide-y divide-slate-100 text-sm">{archived.map(item)}</ul>
          </details>
        </Card>
      )}
      <Providers />
    </div>
  )
}
