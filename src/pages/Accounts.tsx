import { DeleteAccount } from '@/components/DeleteAccount'
import { Providers } from '@/components/Providers'
import { Link } from 'react-router-dom'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { EditableText } from '@/components/ui/editable'
import { today, useAccounts, useAddAccount, useAssumptions, useRates, useRecordBalance, usePensionPots, useProviders, useSetAccountActive, useSnapshots, useUpdateAccount } from '@/lib/data'
import { API_SOURCES, isStale, valueAccounts, type ValuedAccount } from '@/lib/finance'

import { Money } from '@/components/ui/money'

const typeLabels = {
  cash: 'Cash',
  stocks_shares: 'Stocks & Shares',
  pension: 'Pension',
  property: 'Primary home',
  other_property: 'Other property',
  liability: 'Liability',
} as const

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

function Row({ v, stale, fromLedger, potProvider }: { v: ValuedAccount; stale: boolean; fromLedger: boolean; potProvider: string | null }) {
  const [value, setValue] = useState('')
  const record = useRecordBalance()
  const setActive = useSetAccountActive()
  const a = v.account
  const edit = useUpdateAccount()
  const api = a.source ? API_SOURCES[a.source] : undefined
  const providers = useProviders()
  // Parts of the app look these up by name.
  const fixed = ['Mortgage', 'Hope Student Loan', 'Vanessa Student Loan'].includes(a.name)
  const parsed = Number(value)
  const valid = value.trim() !== '' && Number.isFinite(parsed)
  return (
    <tr className={`border-t border-slate-100 ${a.is_active ? '' : 'text-slate-400'}`}>
      <td className="py-2 pr-2">
        {fixed ? (
          <span title="The app finds this account by its name, so it cannot be renamed or retyped">{a.name}</span>
        ) : (
          <EditableText label={`Name of ${a.name}`} value={a.name} className="w-40 text-xs" onSave={(v) => v !== '' && edit.mutate({ id: a.id, name: v })} />
        )}
      </td>
      <td className="py-2 pr-2">
        <Select aria-label={`Owner of ${a.name}`} className="w-24 text-xs" value={a.owner} disabled={edit.isPending} onChange={(e) => edit.mutate({ id: a.id, owner: e.target.value as 'Hope' })}>
          {['Hope', 'Vanessa', 'Joint'].map((o) => (
            <option key={o}>{o}</option>
          ))}
        </Select>
      </td>
      <td className="py-2 pr-2">
        {fixed || fromLedger || api ? (
          typeLabels[a.type]
        ) : (
          <Select aria-label={`Type of ${a.name}`} className="w-28 text-xs" value={a.type} disabled={edit.isPending} onChange={(e) => edit.mutate({ id: a.id, type: e.target.value as 'cash' })}>
            {Object.entries(typeLabels).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </td>
      <td className="py-2 pr-2">
        <Select aria-label={`Provider of ${a.name}`} className="w-24 text-xs" value={a.provider ?? potProvider ?? ''} disabled={edit.isPending} onChange={(e) => edit.mutate({ id: a.id, provider: e.target.value || null })}>
          <option value="">—</option>
          {providers.names.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </Select>
        <ErrorNote error={edit.error} />
      </td>
      <td className="py-2 pr-2 text-right tabular-nums">{v.native ? <Money value={v.native} currency={a.currency} /> : '—'}</td>
      <td className="py-2 pr-2 text-right tabular-nums">{v.gbp ? <Money value={v.gbp} /> : '—'}</td>
      <td className="py-2 pr-2">
        <span className="whitespace-nowrap">{v.asOf ?? 'never'}</span>
        {a.is_active && stale && <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-900">stale</span>}
      </td>
      <td className="py-2">
        {fromLedger && (
          <span className="text-xs text-slate-600">
            From the loan ledger: <Link className="underline" to="/student-loans?tab=upload">upload statements</Link>
          </span>
        )}
        {api && (
          <span className="text-xs text-slate-600">
            From the {api.name} connection only: <Link className="underline" to={api.page}>{v.native ? 'sync' : 'connect and sync'}</Link>
          </span>
        )}
        {a.is_active && !fromLedger && !api && (
          <form
            className="flex gap-1"
            onSubmit={(e) => {
              e.preventDefault()
              if (!v.rate || !valid) return
              record.mutate({ account_id: a.id, native_value: parsed, fx_rate_to_gbp: v.rate.rate.toNumber() }, { onSuccess: () => setValue('') })
            }}
          >
            <Input
              aria-label={`New balance for ${a.name}`}
              className="h-8 w-20 text-xs"
              inputMode="decimal"
              placeholder={`New ${a.currency}`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
            <Button size="sm" type="submit" disabled={!valid || !v.rate || record.isPending}>
              Save
            </Button>
          </form>
        )}
        {record.error && <ErrorNote error={record.error} />}
      </td>
      <td className="py-2 pl-2">
        <div className="flex flex-col items-start">
        <Button size="sm" variant="ghost" onClick={() => setActive.mutate({ id: a.id, is_active: !a.is_active })}>
          {a.is_active ? 'Archive' : 'Restore'}
        </Button>
        {fixed || fromLedger ? (
          <span className="block px-3 text-xs text-slate-400" title="The app needs this account; archive it instead">
            Required
          </span>
        ) : (
          <DeleteAccount id={a.id} name={a.name} source={a.source} />
        )}
        </div>
      </td>
    </tr>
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
  // After a live Monzo sync, the workbook's placeholder cash accounts (source monzo, no linked account) double count.
  const accs = accounts.data ?? []
  const liveMonzo = accs.some((a) => a.source === 'monzo' && a.external_account_id)
  const placeholders = accs.filter((a) => a.is_active && a.source === 'monzo' && !a.external_account_id && a.type === 'cash')
  const noRate = valued.filter((v) => v.account.is_active && !v.rate).map((v) => v.account.currency)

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
      <Card className="overflow-x-auto">
        {valued.length === 0 ? (
          <p className="text-slate-600">No accounts yet.</p>
        ) : (
          <table className="w-full min-w-[56rem] text-xs">
            <thead>
              <tr className="text-left text-slate-600">
                <th className="py-1 pr-2">Account</th>
                <th className="py-1 pr-2">Owner</th>
                <th className="py-1 pr-2">Type</th>
                <th className="py-1 pr-2">Provider</th>
                <th className="py-1 pr-2 text-right">Balance</th>
                <th className="py-1 pr-2 text-right">GBP</th>
                <th className="py-1 pr-2">As of</th>
                <th className="py-1">Update balance (today, {today()})</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {valued.map((v) => (
                <Row key={v.account.id} v={v} stale={isStale(v.asOf, today(), threshold)} fromLedger={snapshots.fromLedger.has(v.account.id)} potProvider={pots.data?.find((p) => p.account_id === v.account.id)?.provider ?? null} />
              ))}
            </tbody>
          </table>
        )}
      </Card>
      <Providers />
    </div>
  )
}
