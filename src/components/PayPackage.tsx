import { useState } from 'react'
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

  return (
    <div className="mb-4 text-sm">
      <ErrorNote error={update.error ?? create.error ?? set.error} />
      <p className="mb-2 font-medium">{mine.length > 0 ? 'Starting pay (before the changes below)' : 'Pay'}</p>
      <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2">
        <dt>Gross salary (annual)</dt>
        <dd>
          <EditableNumber label={`${person} gross salary`} value={starting.salary} onSave={(v) => store('salary', { gross_annual: v })} />
        </dd>
        <dt>Salary sacrifice (monthly)</dt>
        <dd>
          <EditableNumber label={`${person} salary sacrifice per month`} value={starting.sacrificeMonthly} onSave={(v) => store('salary', { salary_sacrifice_monthly: v })} />
        </dd>
        <dt>Gross bonus (annual)</dt>
        <dd>
          <EditableNumber label={`${person} gross bonus`} value={starting.bonus} onSave={(v) => store('bonus', { gross_annual: v })} />
        </dd>
        <dt>Bonus sacrifice (annual)</dt>
        <dd>
          <EditableNumber label={`${person} bonus sacrifice`} value={starting.bonusSacrifice} onSave={(v) => store('bonus', { bonus_sacrifice_annual: v })} />
        </dd>
        <dt>Bonus paid in</dt>
        <dd>
          <MonthSelect label={`${person} bonus month`} value={starting.bonusMonth} onChange={(m) => store('bonus', { pay_month: m })} />
        </dd>
      </dl>

      <div className="mt-4 border-t border-slate-100 pt-3">
        <p className="font-medium">Pay changes</p>
        {mine.length === 0 ? (
          <p className="text-slate-500">None. Add one when salary or bonus changes, from the first month paid at the new figures.</p>
        ) : (
          <ul aria-label={`${person} pay changes`}>
            {mine.map((c) => (
              <li key={c.from} className="flex items-start justify-between gap-2 border-t border-slate-100 py-2 first:border-t-0">
                <span>
                  <strong>From {monthLabel(c.from)}</strong>: salary <Money value={c.salary} />
                  {c.sacrificeMonthly > 0 && (
                    <>
                      , sacrificing <Money value={c.sacrificeMonthly} /> a month
                    </>
                  )}
                  ; bonus <Money value={c.bonus} /> in {MONTHS[c.bonusMonth - 1]}
                  {c.bonusSacrifice > 0 && (
                    <>
                      {' '}
                      (<Money value={c.bonusSacrifice} /> sacrificed)
                    </>
                  )}
                </span>
                <Button size="sm" variant="ghost" aria-label={`Remove the ${monthLabel(c.from)} change for ${person}`} disabled={set.isPending} onClick={() => save(changes.filter((x) => x !== c))}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        {mine.length > 0 && (
          <p className="mt-1 text-slate-500">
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
    </div>
  )
}
