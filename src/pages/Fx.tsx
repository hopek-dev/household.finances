import { format, parseISO } from 'date-fns'
import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { Hero, Stat, StatStrip } from '@/components/ui/stat'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { GbpUsdTool } from '@/components/GbpUsdTool'
import { Card } from '@/components/ui/card'
import { ErrorNote, Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { EditableDate, EditableNumber } from '@/components/ui/editable'
import { today, useAssumptions, useDeleteFx, useFxFeedRun, useFxRows, useRates, useSaveFx, useUpdateFx, useUpdateRates } from '@/lib/data'
import { isStale } from '@/lib/finance'

const schema = z.object({
  currency: z
    .string()
    .trim()
    .length(3, 'Use a 3-letter currency code')
    .transform((c) => c.toUpperCase())
    .refine((c) => c !== 'GBP', 'GBP is the base currency'),
  rate_to_gbp: z.coerce.number<string>().positive('Rate must be above 0'),
  as_of: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  is_override: z.boolean(),
})
type FormIn = z.input<typeof schema>

const TABS = [
  { key: 'rates', label: 'Rates' },
  { key: 'tool', label: 'GBP to USD forwards' },
  { key: 'history', label: 'History' },
] as const

export function Fx() {
  const [tab, setTab] = usePageTab(TABS)
  const rows = useFxRows()
  const { rates } = useRates()
  const assumptions = useAssumptions()
  const save = useSaveFx()
  const del = useDeleteFx()
  const update = useUpdateFx()
  const feed = useUpdateRates()
  const lastRun = useFxFeedRun()
  const form = useForm<FormIn, unknown, z.output<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { currency: '', rate_to_gbp: '', as_of: today(), is_override: true } })
  const { errors } = form.formState
  const threshold = Number(assumptions.data?.get('stale_balance_days')?.value_numeric ?? 30)

  if (rows.isLoading) return <p>Loading…</p>
  if (rows.error) return <ErrorNote error={rows.error} />

  const current = Object.entries(rates).filter(([c]) => c !== 'GBP')
  const rowFor = (currency: string, asOf: string) => (rows.data ?? []).find((r) => r.currency.trim() === currency && r.as_of === asOf)
  const setRate = (id: string, rate: number) => rate > 0 && update.mutate({ id, rate_to_gbp: Number(rate.toFixed(8)), is_override: true })
  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="FX rates"
        description="Pounds per one unit of each currency, updated from Frankfurter. The newest rate is used; a rate you type is never replaced for its day."
        actions={
          <Button onClick={() => feed.mutate()} disabled={feed.isPending}>
            {feed.isPending ? 'Updating…' : 'Update now'}
          </Button>
        }
      />
      <ErrorNote error={update.error ?? feed.error} />
      {feed.data && (
        <p role="status" className={`text-sm ${feed.data.status === 'ok' ? 'text-green-800' : 'text-amber-900'}`}>
          {feed.data.saved} rate{feed.data.saved === 1 ? '' : 's'} updated{feed.data.kept > 0 ? `, ${feed.data.kept} typed or imported for the day kept` : ''}.{' '}
          {feed.data.message}
        </p>
      )}
      {!feed.data && lastRun.data && (
        <p role={lastRun.data.status === 'error' ? 'alert' : undefined} className={`text-sm ${lastRun.data.status === 'ok' ? 'text-slate-500' : 'text-amber-900'}`}>
          Feed {lastRun.data.status === 'error' ? 'failed' : 'last ran'}
          {lastRun.data.finished_at ? ` ${format(parseISO(lastRun.data.finished_at), 'd MMM yyyy, HH:mm')}` : ''}
          {lastRun.data.error ? `: ${lastRun.data.error}` : '.'}
        </p>
      )}





      <PageTabs tabs={TABS} active={tab} onChange={setTab} label="FX views">
        {tab === 'rates' && (
          <>
          {rates.USD && (
            <Hero tone="teal" label="1 US dollar in pounds" value={`£${rates.USD.rate.toSignificantDigits(5).toString()}`} sub={`£1 = ${rates.USD.rate.pow(-1).toSignificantDigits(5).toString()} USD · ${rates.USD.asOf}`} />
          )}
          {current.length > 0 && (
            <StatStrip columns={5}>
              {current.map(([c, r]) => (
                <Stat key={c} label={`1 ${c} in pounds`} value={`£${r.rate.toSignificantDigits(5).toString()}`} sub={`£1 = ${r.rate.pow(-1).toSignificantDigits(5).toString()} ${c} · ${r.asOf}`} />
              ))}
            </StatStrip>
          )}
          <Card className="overflow-x-auto">
            <h2 className="mb-2 font-semibold">In force</h2>
            {current.length === 0 ? (
              <p className="text-slate-600">No rates yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1">Currency</th>
                    <th className="py-1 text-right">GBP per unit</th>
                    <th className="py-1 text-right">Units per GBP</th>
                    <th className="py-1 pl-4">As of</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {current.map(([c, r]) => (
                    <tr key={c} className="border-t border-slate-100">
                      <td className="py-1">{c}</td>
                      <td className="py-1 text-right">
                        <EditableNumber label={`${c} GBP per unit`} value={Number(r.rate.toSignificantDigits(8))} onSave={(v) => setRate(rowFor(c, r.asOf)!.id, v)} />
                      </td>
                      <td className="py-1 text-right">
                        <EditableNumber label={`${c} units per GBP`} value={Number(r.rate.pow(-1).toSignificantDigits(6))} onSave={(v) => v > 0 && setRate(rowFor(c, r.asOf)!.id, 1 / v)} />
                      </td>
                      <td className="py-1 pl-4">
                        {r.asOf}
                        {r.isOverride && <span className="ml-1 rounded bg-slate-100 px-1 text-xs">override</span>}
                        {isStale(r.asOf, today(), threshold) && <span className="ml-1 rounded bg-amber-100 px-1 text-xs text-amber-900">stale</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Card>
            <h2 className="mb-2 font-semibold">Set a rate</h2>
            <form
              className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
              onSubmit={form.handleSubmit(async (v) => {
                await save.mutateAsync(v)
                form.reset({ currency: '', rate_to_gbp: '', as_of: today(), is_override: true })
              })}
            >
              <Field label="Currency" error={errors.currency?.message}>
                <Input maxLength={3} {...form.register('currency')} />
              </Field>
              <Field label="GBP per unit" error={errors.rate_to_gbp?.message}>
                <Input inputMode="decimal" {...form.register('rate_to_gbp')} />
              </Field>
              <Field label="As of" error={errors.as_of?.message}>
                <Input {...form.register('as_of')} />
              </Field>
              <label className="flex items-end gap-2 pb-2 text-sm">
                <input type="checkbox" {...form.register('is_override')} /> Keep for this day (the feed will not replace it)
              </label>
              <div className="sm:col-span-2 lg:col-span-4">
                <Button type="submit" disabled={save.isPending}>
                  Save rate
                </Button>
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <ErrorNote error={save.error} />
              </div>
            </form>
          </Card>
          </>
        )}
        {tab === 'tool' && (
          <>
          <GbpUsdTool />
          </>
        )}
        {tab === 'history' && (
          <>
          <Card className="overflow-x-auto">
            <h2 className="mb-2 font-semibold">History</h2>
            <table className="w-full text-sm">
              <tbody className="tabular-nums">
                {(rows.data ?? []).map((r) => (
                  <tr key={r.id} className="border-t border-slate-100">
                    <td className="py-1">{r.currency}</td>
                    <td className="py-1">
                      {r.currency.trim() === 'GBP' ? (
                        r.rate_to_gbp
                      ) : (
                        <EditableNumber label={`${r.currency.trim()} rate on ${r.as_of}`} value={r.rate_to_gbp} onSave={(v) => setRate(r.id, v)} />
                      )}
                    </td>
                    <td className="py-1">
                      <EditableDate label={`${r.currency.trim()} date ${r.as_of}`} value={r.as_of} onSave={(v) => update.mutate({ id: r.id, as_of: v })} />
                    </td>
                    <td className="py-1">{r.source}{r.is_override ? ' (override)' : ''}</td>
                    <td className="py-1 text-right">
                      {r.currency !== 'GBP' && (
                        <Button size="sm" variant="ghost" onClick={() => del.mutate(r.id)}>
                          Delete
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ErrorNote error={del.error} />
          </Card>
          </>
        )}
      </PageTabs>
    </div>
  )
}
