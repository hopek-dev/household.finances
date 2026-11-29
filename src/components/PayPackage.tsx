import { useState, type ReactNode } from 'react'
import { format, parseISO } from 'date-fns'
import { Button } from '@/components/ui/button'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Money } from '@/components/ui/money'
import { today, useAddIncome, useSetAssumption, useUpdateIncome } from '@/lib/data'
import { packageAt, startingPackage, type PayChange } from '@/lib/finance'

type Row = { id: string; person: string; type: string; gross_annual: number; salary_sacrifice_monthly: number; bonus_sacrifice_annual: number; pay_month: number | null }

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthLabel = (ym: string) => format(parseISO(`${ym}-01`), 'MMM yyyy')

function MonthSelect({ label, value, onChange }: { label: string; value: number; onChange: (m: number) => void }) {
  return (
    <Select aria-label={label} className="w-36" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {MONTHS.map((m, i) => (
        <option key={m} value={i + 1}>
          {m}
        </option>
      ))}
    </Select>
  )
}

export const SectionTitle = ({ children }: { children: ReactNode }) => <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{children}</h3>

/** One person's pay: the starting figures, when the bonus is paid, and changes that take effect from a month. */
export function PayPackageEditor({ person, rows, changes }: { person: 'Hope' | 'Vanessa'; rows: Row[]; changes: PayChange[] }) {
  const update = useUpdateIncome()
  const create = useAddIncome()
  const set = useSetAssumption()
  const salary = rows.find((r) => r.person === person && r.type === 'salary')
  const bonus = rows.find((r) => r.person === person && r.type === 'bonus')
  const starting = startingPackage(rows, person)
  const mine = changes.filter((c) => c.person === person)
  const store = (type: 'salary' | 'bonus', values: { gross_annual?: number; salary_sacrifice_monthly?: number; bonus_sacrifice_annual?: number; pay_month?: number }) => {
    const row = type === 'salary' ? salary : bonus
    if (row) update.mutate({ id: row.id, ...values })
    else create.mutate({ person, type, ...values })
  }
  const [draft, setDraft] = useState<Record<string, string> | null>(null)

  const save = (next: PayChange[], then?: () => void) =>
    set.mutate({ key: 'pay_changes', value_type: 'text', value_text: JSON.stringify(next), notes: 'Pay changes by person and month (Income & Tax)' }, { onSuccess: () => then?.() })

  const openForm = () => {
    // Starts from the latest figures, so only what changes needs typing.
    const latest = mine.at(-1) ?? starting
    setDraft({
      from: today().slice(0, 7),
      salary: String(latest.salary),
      sacrificeMonthly: String(latest.sacrificeMonthly),
      bonus: String(latest.bonus),
      bonusSacrifice: String(latest.bonusSacrifice),
      bonusMonth: String(latest.bonusMonth),
    })
  }
  const amounts = ['salary', 'sacrificeMonthly', 'bonus', 'bonusSacrifice'] as const
  const valid = draft !== null && /^\d{4}-\d{2}$/.test(draft.from!) && amounts.every((k) => draft[k]!.trim() !== '' && Number(draft[k]) >= 0)
  const add = () => {
    if (!draft || !valid) return
    const change: PayChange = {
      person,
      from: draft.from!,
      salary: Number(draft.salary),
      sacrificeMonthly: Number(draft.sacrificeMonthly),
      bonus: Number(draft.bonus),
      bonusSacrifice: Number(draft.bonusSacrifice),
      bonusMonth: Number(draft.bonusMonth),
    }
    save([...changes.filter((c) => !(c.person === person && c.from === change.from)), change], () => setDraft(null))
  }
  const now = packageAt(rows, changes, person, today().slice(0, 7))
  const field = (key: (typeof amounts)[number] | 'from', label: string, type = 'text') => (
    <Field label={label}>
      <Input aria-label={`${person} new ${label.toLowerCase()}`} type={type} inputMode={type === 'text' ? 'decimal' : undefined} value={draft![key]} onChange={(e) => setDraft({ ...draft!, [key]: e.target.value })} />
    </Field>
  )

  const amountRow = (label: string, name: string, value: number, onSave: (v: number) => void) => (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-slate-600">{label}</span>
      <span className="inline-flex items-center gap-1.5">
        <span className="text-slate-400">£</span>
        <EditableNumber label={name} value={value} className="w-28 text-right" onSave={onSave} />
      </span>
    </div>
  )

  return (
    <section className="text-sm">
      <ErrorNote error={update.error ?? create.error ?? set.error} />
      <SectionTitle>{mine.length > 0 ? 'Starting pay, before the changes below' : 'Pay'}</SectionTitle>
      <div className="grid gap-3 2xl:grid-cols-2">
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3">
          <p className="font-semibold">Salary</p>
          {amountRow('A year, before tax', `${person} gross salary`, starting.salary, (v) => store('salary', { gross_annual: v }))}
          {amountRow('Sacrificed each month', `${person} salary sacrifice per month`, starting.sacrificeMonthly, (v) => store('salary', { salary_sacrifice_monthly: v }))}
        </div>
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3">
          <p className="font-semibold">Bonus</p>
          {amountRow('A year, before tax', `${person} gross bonus`, starting.bonus, (v) => store('bonus', { gross_annual: v }))}
          {amountRow('Sacrificed from it', `${person} bonus sacrifice`, starting.bonusSacrifice, (v) => store('bonus', { bonus_sacrifice_annual: v }))}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600">Paid in</span>
            <MonthSelect label={`${person} bonus month`} value={starting.bonusMonth} onChange={(m) => store('bonus', { pay_month: m })} />
          </div>
        </div>
      </div>

      <div className="mt-5">
        <SectionTitle>Pay changes</SectionTitle>
        {mine.length === 0 ? (
          <p className="text-slate-500">None. Add one when salary or bonus changes, from the first month paid at the new figures.</p>
        ) : (
          <ul aria-label={`${person} pay changes`} className="flex flex-col gap-2">
            {mine.map((c) => (
              <li key={c.from} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 border-l-4 border-l-blue-500 p-3">
                <div>
                  <p className="font-semibold">From {monthLabel(c.from)}</p>
                  <p>
                    Salary <Money value={c.salary} />
                    {c.sacrificeMonthly > 0 && (
                      <>
                        , sacrificing <Money value={c.sacrificeMonthly} /> a month
                      </>
                    )}
                  </p>
                  <p className="text-slate-600">
                    Bonus <Money value={c.bonus} /> in {MONTHS[c.bonusMonth - 1]}
                    {c.bonusSacrifice > 0 && (
                      <>
                        {' '}
                        (<Money value={c.bonusSacrifice} /> sacrificed)
                      </>
                    )}
                  </p>
                </div>
                <Button size="sm" variant="ghost" aria-label={`Remove the ${monthLabel(c.from)} change for ${person}`} disabled={set.isPending} onClick={() => save(changes.filter((x) => x !== c))}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        {mine.length > 0 && (
          <p className="mt-2 text-slate-500">
            Salary now: <Money value={now.salary} />
          </p>
        )}
        {draft === null ? (
          <Button size="sm" variant="outline" className="mt-2" onClick={openForm}>
            Add a pay change
          </Button>
        ) : (
          <form
            className="mt-2 grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
          >
            {field('from', 'Takes effect from', 'month')}
            {field('salary', 'Salary (annual)')}
            {field('sacrificeMonthly', 'Salary sacrifice (monthly)')}
            {field('bonus', 'Bonus (annual)')}
            {field('bonusSacrifice', 'Bonus sacrifice')}
            <Field label="Bonus paid in">
              <MonthSelect label={`${person} new bonus month`} value={Number(draft.bonusMonth)} onChange={(m) => setDraft({ ...draft, bonusMonth: String(m) })} />
            </Field>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" size="sm" disabled={!valid || set.isPending}>
                {set.isPending ? 'Saving…' : 'Save change'}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </section>
  )
}
