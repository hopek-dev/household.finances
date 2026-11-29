import { useState } from 'react'
import { ChartCard, ShareBar } from '@/components/charts'
import { Button } from '@/components/ui/button'
import { ErrorNote } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Money } from '@/components/ui/money'
import { today, useAssumptionRows, useSetAssumption } from '@/lib/data'
import { CLASSES, currentAssumptions, defaultMix, lookThrough, mixTotal, parseMixes, type Exposure, type Mix, type ValuedAccount } from '@/lib/finance'

/** One colour per class, always the same whichever are present. */
const COLOURS: Record<string, string> = {
  Equities: 'var(--series-1)',
  'Real estate': 'var(--series-2)',
  Bonds: 'var(--series-3)',
  Cash: 'var(--series-4)',
  'Not classified': '#94a3b8',
}

function EditMix({ mix, onSave, onCancel, saving }: { mix: Mix; onSave: (fund: string, weights: Mix['weights']) => void; onCancel: () => void; saving: boolean }) {
  const [fund, setFund] = useState(mix.fund)
  const [weights, setWeights] = useState<Record<string, string>>(Object.fromEntries(CLASSES.map((c) => [c, String(mix.weights[c] ?? '')])))
  const numbers = Object.fromEntries(CLASSES.map((c) => [c, Number(weights[c] || 0)]).filter(([, n]) => (n as number) > 0)) as Mix['weights']
  const total = mixTotal(numbers)
  const valid = CLASSES.every((c) => Number.isFinite(Number(weights[c] || 0)) && Number(weights[c] || 0) >= 0) && Math.abs(total - 100) <= 0.5

  return (
    <div className="mt-2 rounded-xl bg-slate-50 p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <label className="col-span-2 flex flex-col gap-1 text-xs sm:col-span-3 lg:col-span-1">
          Fund
          <Input aria-label="Fund name" value={fund} onChange={(e) => setFund(e.target.value)} />
        </label>
        {CLASSES.map((c) => (
          <label key={c} className="flex flex-col gap-1 text-xs">
            {c} %
            <Input aria-label={`${c} percentage`} inputMode="decimal" value={weights[c] ?? ''} onChange={(e) => setWeights({ ...weights, [c]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-end gap-2 text-xs">
        <span className={`mr-auto ${valid ? 'text-slate-500' : 'text-amber-900'}`}>Total {Math.round(total * 10) / 10}% (should be 100%)</span>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={!valid || saving} onClick={() => onSave(fund.trim(), numbers)}>
          Save mix
        </Button>
      </div>
    </div>
  )
}

/** Exposure by what is really held (equities, real estate, bonds, cash), looking through pensions and funds. */
export function AssetClassExposure({ rows, valued }: { rows: Exposure[]; valued: ValuedAccount[] }) {
  const assumptionRows = useAssumptionRows()
  const setAssumption = useSetAssumption()
  const [includeHome, setIncludeHome] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [active, setActive] = useState<string | null>(null)

  const typed = parseMixes(currentAssumptions(assumptionRows.data ?? [], today()).get('holdings_mix'))
  const homes = valued
    .filter((v) => v.account.type === 'property' && v.account.is_active && v.gbp !== null)
    .map((v) => ({ id: v.account.id, name: v.account.name, gbp: v.gbp!.toNumber() }))
  const holdings = [...rows.map((r) => ({ id: r.id, name: r.name, gbp: r.gbp })), ...(includeHome ? homes : [])]
    .map((h) => {
      const account = valued.find((v) => v.account.id === h.id)!.account
      return { ...h, mix: typed[h.id] ?? defaultMix(account) }
    })
    .sort((a, b) => b.gbp - a.gbp)
  const parts = lookThrough(holdings)
  const total = parts.reduce((a, p) => a + p.value, 0)

  const save = (id: string, fund: string, weights: Mix['weights'] | null) => {
    const next: Record<string, { fund: string; weights: Mix['weights'] }> = Object.fromEntries(Object.entries(typed).map(([k, m]) => [k, { fund: m.fund, weights: m.weights }]))
    if (weights === null) delete next[id]
    else next[id] = { fund, weights }
    setAssumption.mutate({ key: 'holdings_mix', value_type: 'text', value_text: JSON.stringify(next), notes: 'What each holding is invested in' }, { onSuccess: () => setEditing(null) })
  }

  return (
    <ChartCard
      title="What it is invested in"
      subtitle="Looks inside pensions and funds, so equities, real estate, bonds and cash add up across accounts"
      actions={
        <label className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" checked={includeHome} onChange={(e) => setIncludeHome(e.target.checked)} />
          Include your home
        </label>
      }
    >
      <ErrorNote error={assumptionRows.error ?? setAssumption.error} />
      {total <= 0 ? (
        <p className="text-sm text-slate-500">No valued holdings yet.</p>
      ) : (
        <ShareBar data={parts.map((p) => ({ ...p, color: COLOURS[p.name]! }))} label="Exposure by asset class" active={active} onActive={setActive} />
      )}

      <h3 className="mt-5 mb-1 text-sm font-semibold">How each holding is split</h3>
      <ul className="divide-y divide-slate-100">
        {holdings.map((h) => (
          <li key={h.id} aria-label={h.name} className="py-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">
                  {h.name} <span className="font-normal text-slate-500">· {h.mix.fund}</span>
                  {h.mix.assumed && <span className="ml-1 rounded bg-amber-100 px-1 text-[11px] text-amber-900">assumed</span>}
                </p>
                <p className="text-xs text-slate-700">
                  {CLASSES.filter((c) => h.mix.weights[c])
                    .map((c) => `${c} ${Math.round((h.mix.weights[c]! / mixTotal(h.mix.weights)) * 1000) / 10}%`)
                    .join(' · ')}
                </p>
                <p className="text-[11px] text-slate-500">{h.mix.source}</p>
              </div>
              <p className="text-sm font-semibold tabular-nums">
                <Money value={h.gbp} />
              </p>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" aria-label={`Edit the mix for ${h.name}`} aria-expanded={editing === h.id} onClick={() => setEditing(editing === h.id ? null : h.id)}>
                  Edit
                </Button>
                {typed[h.id] && (
                  <Button size="sm" variant="ghost" aria-label={`Reset the mix for ${h.name}`} disabled={setAssumption.isPending} onClick={() => save(h.id, '', null)}>
                    Reset
                  </Button>
                )}
              </div>
            </div>
            {editing === h.id && <EditMix mix={h.mix} saving={setAssumption.isPending} onCancel={() => setEditing(null)} onSave={(fund, weights) => save(h.id, fund, weights)} />}
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}
