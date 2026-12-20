import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableText } from '@/components/ui/editable'
import { ErrorNote, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useAddCategory, useAllCategories, useRemoveCategory, useUpdateCategory } from '@/lib/data'
import { isLinkedCategory } from '@/lib/finance'

type Section = 'income' | 'required' | 'discretionary' | 'savings' | 'investments' | 'capital'
const SECTIONS: Record<Section, string> = { income: 'Income', required: 'Required spending', discretionary: 'Discretionary spending', savings: 'Cash savings', investments: 'Investments', capital: 'Capital purchases' }
const sectionOf = (c: { kind: string; group: string | null }): Section => (c.kind === 'income' ? 'income' : ((c.group as Section | null) ?? 'discretionary'))
/** The usual categories for money that is set aside rather than spent. */
const USUAL: { name: string; section: Section }[] = [
  { name: 'Investments', section: 'investments' },
  { name: 'Savings', section: 'savings' },
  { name: 'Property deposit', section: 'capital' },
  { name: 'Home buying costs', section: 'capital' },
  { name: 'Large one-off purchases', section: 'capital' },
]
const columnsFor = (s: Section) => ({ kind: s === 'income' ? ('income' as const) : ('expense' as const), group: s === 'income' ? null : s })

/** Add, rename, move and remove budget categories. Removing archives, so it can be undone. */
export function CategoryManager() {
  const categories = useAllCategories()
  const add = useAddCategory()
  const update = useUpdateCategory()
  const remove = useRemoveCategory()
  const [name, setName] = useState('')
  const [section, setSection] = useState<Section>('discretionary')
  const [removing, setRemoving] = useState<{ id: string; moveTo: string } | null>(null)

  const all = categories.data ?? []
  const active = all.filter((c) => c.is_active)
  const archived = all.filter((c) => !c.is_active)
  const taken = (n: string, except?: string) => all.some((c) => c.id !== except && c.name.toLowerCase() === n.trim().toLowerCase())
  const missingUsual = categories.data ? USUAL.filter((u) => !taken(u.name)) : []
  const nextOrder = (s: Section) => Math.max(0, ...all.filter((c) => sectionOf(c) === s).map((c) => c.sort_order)) + 1

  return (
    <Card className="text-sm">
      <details>
        <summary className="cursor-pointer font-semibold">Manage categories ({active.length})</summary>
        <ErrorNote error={categories.error ?? add.error ?? update.error ?? remove.error} />

        <form
          className="my-3 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim() === '' || taken(name)) return
            add.mutate({ name: name.trim(), ...columnsFor(section), sort_order: nextOrder(section) }, { onSuccess: () => setName('') })
          }}
        >
          <Input aria-label="New category name" className="w-64" placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} />
          <Select aria-label="New category section" className="w-52" value={section} onChange={(e) => setSection(e.target.value as Section)}>
            {Object.entries(SECTIONS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
          <Button type="submit" size="sm" disabled={name.trim() === '' || taken(name) || add.isPending}>
            Add category
          </Button>
          {name.trim() !== '' && taken(name) && <span className="text-amber-900">That name is already used (check the removed ones below).</span>}
        </form>

        {missingUsual.length > 0 && (
          <Button
            className="mb-3"
            size="sm"
            variant="outline"
            disabled={add.isPending}
            onClick={async () => {
              for (const [i, u] of missingUsual.entries()) await add.mutateAsync({ name: u.name, ...columnsFor(u.section), sort_order: 500 + i }).catch(() => {})
            }}
          >
            Add the usual savings, investment and capital categories
          </Button>
        )}
        {add.error && /enum/i.test(add.error.message) && <p className="text-amber-900">Run migrations 20260101000013_savings_capital.sql and 20260101000017_investments_group.sql in Supabase first.</p>}

        {(Object.keys(SECTIONS) as Section[]).map((s) => (
          <div key={s} className="mb-3">
            <h3 className="mb-1 font-medium">{SECTIONS[s]}</h3>
            <ul className="flex flex-col gap-1">
              {active
                .filter((c) => sectionOf(c) === s)
                .map((c) => {
                  const linked = isLinkedCategory(c.name)
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-2">
                      {linked ? (
                        <span className="w-64 px-3" title="The app fills this budget from another page by its name, so it cannot be renamed or moved">
                          {c.name} <span className="text-xs text-slate-500">(linked)</span>
                        </span>
                      ) : (
                        <>
                          <EditableText label={`Name of category ${c.name}`} value={c.name} className="w-64" onSave={(v) => v !== '' && !taken(v, c.id) && update.mutate({ id: c.id, name: v })} />
                          <Select
                            aria-label={`Section of ${c.name}`}
                            className="w-52"
                            value={s}
                            disabled={update.isPending}
                            onChange={(e) => update.mutate({ id: c.id, ...columnsFor(e.target.value as Section), sort_order: nextOrder(e.target.value as Section) })}
                          >
                            {Object.entries(SECTIONS).map(([k, label]) => (
                              <option key={k} value={k}>
                                {label}
                              </option>
                            ))}
                          </Select>
                        </>
                      )}
                      {removing?.id === c.id ? (
                        <span className="flex flex-wrap items-center gap-2 rounded-md bg-amber-50 p-1">
                          Move its transactions and rules to
                          <Select aria-label={`Move ${c.name} to`} className="w-52" value={removing.moveTo} onChange={(e) => setRemoving({ id: c.id, moveTo: e.target.value })}>
                            <option value="">nowhere (uncategorised)</option>
                            {active
                              .filter((x) => x.id !== c.id && x.kind === c.kind)
                              .map((x) => (
                                <option key={x.id} value={x.id}>
                                  {x.name}
                                </option>
                              ))}
                          </Select>
                          <Button size="sm" disabled={remove.isPending} onClick={() => remove.mutate({ id: c.id, moveTo: removing.moveTo || null }, { onSuccess: () => setRemoving(null) })}>
                            Confirm removal
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <Button size="sm" variant="ghost" aria-label={`Remove ${c.name}`} onClick={() => setRemoving({ id: c.id, moveTo: '' })}>
                          Remove
                        </Button>
                      )}
                    </li>
                  )
                })}
            </ul>
          </div>
        ))}

        {archived.length > 0 && (
          <div>
            <h3 className="mb-1 font-medium">Removed</h3>
            <ul className="flex flex-col gap-1">
              {archived.map((c) => (
                <li key={c.id} className="flex items-center gap-2 text-slate-600">
                  <span className="w-64 px-3">{c.name}</span>
                  <Button size="sm" variant="ghost" disabled={update.isPending} onClick={() => update.mutate({ id: c.id, is_active: true })}>
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-xs text-slate-500">A restored category gets its budget amounts back; transactions and rules that were moved stay where they went.</p>
          </div>
        )}
      </details>
    </Card>
  )
}
