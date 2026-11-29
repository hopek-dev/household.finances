import { axisProps, axisTitle, gridProps, legendProps, tooltipProps } from '@/components/charts'
import { useMemo, useState } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useDeleteScenario, useSaveScenario, useScenarios } from '@/lib/data'
import { scheduleMonthLabel, type LoanPlan } from '@/lib/finance'
import {
  addMonthsYm,
  buildPlan,
  combinedBalance,
  EMPTY_WHATIF,
  impactGrid,
  nextMonthNamed,
  parseWhatIf,
  summarisePlan,
  type PlanBase,
  type PlanSummary,
  type WhatIfInputs,
} from '@/lib/loan-whatif'
import { Money } from '@/components/ui/money'
import { formatCompactGBP, formatMoney } from '@/lib/money'

type Run = { plan: LoanPlan; summary: PlanSummary } | { error: string }
const GRID_AMOUNTS = [1000, 2500, 5000, 10000, 20000]
const GRID_OFFSETS = [1, 6, 12, 24] // months after the schedule start

type Allocation = WhatIfInputs['oneOffs'][number]['allocation']
let counter = 0
const uid = () => `w${Date.now()}-${counter++}`

/** The saved record: what was changed, and the headline results at the time. */
interface SavedResults {
  hopeCleared: string
  hopeMonths: number
  hopeInterest: number
  vanessaCleared: string | null
  totalInterest: number
  totalPaid: number
}
const asSaved = (s: PlanSummary): SavedResults => ({
  hopeCleared: s.hopeCleared,
  hopeMonths: s.hopeMonths,
  hopeInterest: s.hopeInterest.toDecimalPlaces(2).toNumber(),
  vanessaCleared: s.vanessaCleared,
  totalInterest: s.totalInterest.toDecimalPlaces(2).toNumber(),
  totalPaid: s.totalPaid.toDecimalPlaces(2).toNumber(),
})

/** Change against today's plan: lower is shown red in brackets, higher with a plus sign. */
function Delta({ v, money = true, unit = '' }: { v: number; money?: boolean; unit?: string }) {
  if (Math.abs(v) < 0.005) return <span className="text-slate-400">no change</span>
  if (!money) return v < 0 ? <span className="text-red-700">({Math.abs(v)}{unit})</span> : <span>+{v}{unit}</span>
  return v < 0 ? <Money value={v} /> : <span>+<Money value={v} /></span>
}

export function LoanWhatIf({ base, start, currentMonthly, currentLump, loanNames }: { base: PlanBase; start: string; currentMonthly: number; currentLump: number; loanNames: [string, string] }) {
  const allocationLabel: Record<Allocation, string> = { pro_rata: 'both loans', loan1: loanNames[0], loan2: loanNames[1] }
  const [showSaved, setShowSaved] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [inputs, setInputs] = useState<WhatIfInputs>(EMPTY_WHATIF)
  const [oneOff, setOneOff] = useState<{ month: string; amount: string; allocation: Allocation }>({ month: nextMonthNamed(start, 6), amount: '', allocation: 'pro_rata' })
  const [change, setChange] = useState({ from: addMonthsYm(start, 3), monthly: '' })
  const [name, setName] = useState('')
  const saved = useScenarios()
  const save = useSaveScenario()
  const del = useDeleteScenario()

  const patch = (p: Partial<WhatIfInputs>) => setInputs((cur) => ({ ...cur, ...p }))
  const parsed = useMemo(() => parseWhatIf(inputs, start), [inputs, start])

  const baseline = useMemo(() => summarisePlan(buildPlan(base)), [base])
  const run = useMemo<Run | null>(() => {
    if (parsed.errors.length > 0) return null
    try {
      const plan = buildPlan(base, parsed)
      return { plan, summary: summarisePlan(plan) }
    } catch (e) {
      return { error: e instanceof Error ? e.message : 'Could not run this scenario' }
    }
  }, [base, parsed])
  const scenario = run && 'summary' in run ? run : null
  const changed = inputs.oneOffs.length > 0 || inputs.changes.length > 0 || [inputs.monthly, inputs.lump, inputs.ratePct, inputs.vanessaMonthly, inputs.fx].some((v) => v.trim() !== '') || inputs.vanessaStartMode !== 'settings'

  const grid = useMemo(() => impactGrid(base, GRID_AMOUNTS, GRID_OFFSETS), [base])

  const chart = useMemo(() => {
    if (!scenario) return []
    const basePlan = buildPlan(base)
    const n = Math.min(240, Math.max(baseline.vanessaMonth ?? 96, scenario.summary.vanessaMonth ?? 96, baseline.hopeMonths, scenario.summary.hopeMonths) + 3)
    const a = combinedBalance(basePlan, n)
    const b = combinedBalance(scenario.plan, n)
    return a.map((v, i) => ({ month: scheduleMonthLabel(start, i + 1), 'Today’s plan': v.toDecimalPlaces(0).toNumber(), 'What-if': b[i]!.toDecimalPlaces(0).toNumber() }))
  }, [base, baseline, scenario, start])

  const preset = (p: Partial<WhatIfInputs>) => setInputs({ ...EMPTY_WHATIF, ...p })
  const addOneOff = () => {
    patch({ oneOffs: [...inputs.oneOffs, { id: uid(), ...oneOff }] })
    setOneOff({ ...oneOff, amount: '' })
  }
  const addChange = () => {
    patch({ changes: [...inputs.changes, { id: uid(), ...change }] })
    setChange({ ...change, monthly: '' })
  }

  const rows: { label: string; a: React.ReactNode; b: React.ReactNode; d: React.ReactNode }[] = scenario
    ? [
        { label: 'Hope’s loans cleared', a: `${baseline.hopeCleared} (${baseline.hopeMonths} months)`, b: `${scenario.summary.hopeCleared} (${scenario.summary.hopeMonths} months)`, d: <Delta v={scenario.summary.hopeMonths - baseline.hopeMonths} money={false} unit=" months" /> },
        { label: 'Hope: interest paid', a: <Money value={baseline.hopeInterest} />, b: <Money value={scenario.summary.hopeInterest} />, d: <Delta v={scenario.summary.hopeInterest.minus(baseline.hopeInterest).toNumber()} /> },
        { label: 'Vanessa starts paying', a: baseline.vanessaStart ?? 'not decided yet', b: scenario.summary.vanessaStart ?? 'not decided yet', d: null },
        {
          label: 'Vanessa’s loan cleared',
          a: baseline.vanessaStatus,
          b: scenario.summary.vanessaStatus,
          d: baseline.vanessaMonth && scenario.summary.vanessaMonth ? <Delta v={scenario.summary.vanessaMonth - baseline.vanessaMonth} money={false} unit=" months" /> : null,
        },
        { label: 'Vanessa: interest paid', a: <Money value={baseline.vanessaInterest} />, b: <Money value={scenario.summary.vanessaInterest} />, d: <Delta v={scenario.summary.vanessaInterest.minus(baseline.vanessaInterest).toNumber()} /> },
        { label: 'Both loans: interest paid', a: <Money value={baseline.totalInterest} />, b: <Money value={scenario.summary.totalInterest} />, d: <Delta v={scenario.summary.totalInterest.minus(baseline.totalInterest).toNumber()} /> },
        { label: 'Both loans: total paid', a: <Money value={baseline.totalPaid} />, b: <Money value={scenario.summary.totalPaid} />, d: <Delta v={scenario.summary.totalPaid.minus(baseline.totalPaid).toNumber()} /> },
      ]
    : []

  const savedList = (saved.data ?? []).filter((s) => (s.assumptions as { type?: string } | null)?.type === 'student_loan')

  return (
    <>
      <Card>
        <h2 className="mb-1 text-base font-semibold">What if…</h2>
        <p className="mb-3 text-sm text-slate-600">
          Try a change and compare it with today&apos;s plan. Nothing is saved unless you save a scenario. Amounts are in pounds (the loans are in dollars, converted at today&apos;s rate); schedules
          start in {start}.
        </p>
        <div className="mb-4 flex flex-wrap gap-2" aria-label="Quick scenarios" role="group">
          <Button size="sm" variant="outline" onClick={() => preset({ oneOffs: [{ id: uid(), month: nextMonthNamed(start, 6), amount: '5000', allocation: 'pro_rata' }] })}>
            £5,000 one-off next June
          </Button>
          <Button size="sm" variant="outline" onClick={() => preset({ monthly: String(currentMonthly + 500) })}>
            £500 more every month
          </Button>
          <Button size="sm" variant="outline" onClick={() => preset({ lump: String(currentLump * 2) })}>
            Double the May lump
          </Button>
          <Button size="sm" variant="outline" onClick={() => preset({ changes: [{ id: uid(), from: addMonthsYm(start, 3), monthly: '0' }, { id: uid(), from: addMonthsYm(start, 6), monthly: String(currentMonthly) }] })}>
            Pause payments for 3 months
          </Button>
          <Button size="sm" variant="ghost" disabled={!changed} onClick={() => setInputs(EMPTY_WHATIF)}>
            Reset
          </Button>
        </div>

        <h3 className="mb-2 text-sm font-semibold">Add a one-off payment</h3>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Field label="Month">
            <Input aria-label="One-off month" type="month" min={start} value={oneOff.month} onChange={(e) => setOneOff({ ...oneOff, month: e.target.value })} />
          </Field>
          <Field label="Amount (£)">
            <Input aria-label="One-off amount" inputMode="decimal" value={oneOff.amount} onChange={(e) => setOneOff({ ...oneOff, amount: e.target.value })} />
          </Field>
          <Field label="Applied to">
            <Select aria-label="One-off applied to" value={oneOff.allocation} onChange={(e) => setOneOff({ ...oneOff, allocation: e.target.value as Allocation })}>
              <option value="pro_rata">Both loans</option>
              <option value="loan1">{loanNames[0]}</option>
              <option value="loan2">{loanNames[1]}</option>
            </Select>
          </Field>
          <div className="flex items-end">
            <Button type="button" onClick={addOneOff} disabled={oneOff.amount.trim() === ''}>
              Add payment
            </Button>
          </div>
        </div>

        {(inputs.oneOffs.length > 0 || inputs.changes.length > 0) && (
          <ul className="mt-3 flex flex-col gap-1 text-sm" aria-label="Your changes">
            {inputs.oneOffs.map((o) => (
              <li key={o.id} className="flex items-center justify-between rounded-md bg-slate-100 px-3 py-1">
                <span>
                  <Money value={Number(o.amount) || 0} /> in {o.month} to {allocationLabel[o.allocation]}
                </span>
                <Button size="sm" variant="ghost" aria-label={`Remove the one-off payment in ${o.month}`} onClick={() => patch({ oneOffs: inputs.oneOffs.filter((x) => x.id !== o.id) })}>
                  Remove
                </Button>
              </li>
            ))}
            {inputs.changes.map((c) => (
              <li key={c.id} className="flex items-center justify-between rounded-md bg-slate-100 px-3 py-1">
                <span>
                  From {c.from}: <Money value={Number(c.monthly) || 0} /> a month{Number(c.monthly) === 0 ? ' (paused)' : ''}
                </span>
                <Button size="sm" variant="ghost" aria-label={`Remove the payment change from ${c.from}`} onClick={() => patch({ changes: inputs.changes.filter((x) => x.id !== c.id) })}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}

        <details className="mt-4" open={moreOpen} onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
          <summary className="cursor-pointer text-sm font-medium">More options: change the monthly payment, interest rate, Vanessa&apos;s start, FX</summary>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            <Field label="Change monthly payment from">
              <Input aria-label="Change from month" type="month" min={start} value={change.from} onChange={(e) => setChange({ ...change, from: e.target.value })} />
            </Field>
            <Field label="To (£ a month, 0 pauses)">
              <Input aria-label="Change monthly amount" inputMode="decimal" value={change.monthly} onChange={(e) => setChange({ ...change, monthly: e.target.value })} />
            </Field>
            <div className="flex items-end">
              <Button type="button" onClick={addChange} disabled={change.monthly.trim() === ''}>
                Add change
              </Button>
            </div>
          </div>
          <p className="mb-2 mt-4 text-xs text-slate-500">Leave blank to keep today&apos;s plan.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Hope's monthly payment">
              <Input aria-label="Monthly payment" inputMode="decimal" placeholder={`now ${formatMoney(currentMonthly, 'GBP', { dropZeroCents: true })}`} value={inputs.monthly} onChange={(e) => patch({ monthly: e.target.value })} />
            </Field>
            <Field label="May lump sum">
              <Input aria-label="May lump sum" inputMode="decimal" placeholder={`now ${formatMoney(currentLump, 'GBP', { dropZeroCents: true })}`} value={inputs.lump} onChange={(e) => patch({ lump: e.target.value })} />
            </Field>
            <Field label="Interest rate, % a year">
              <Input aria-label="Interest rate" inputMode="decimal" placeholder="e.g. 5.5" value={inputs.ratePct} onChange={(e) => patch({ ratePct: e.target.value })} />
            </Field>
            <Field label="Vanessa's monthly payment">
              <Input aria-label="Vanessa monthly payment" inputMode="decimal" value={inputs.vanessaMonthly} onChange={(e) => patch({ vanessaMonthly: e.target.value })} />
            </Field>
            <Field label={`Vanessa starts paying (now: ${baseline.vanessaStart ?? 'not decided yet'})`}>
              <div className="flex gap-2">
                <Select
                  aria-label="Vanessa start mode"
                  value={inputs.vanessaStartMode}
                  onChange={(e) => patch({ vanessaStartMode: e.target.value as WhatIfInputs['vanessaStartMode'], vanessaStart: inputs.vanessaStart || nextMonthNamed(start, 6) })}
                >
                  <option value="settings">As in Settings</option>
                  <option value="month">From a month…</option>
                  <option value="none">Not yet (no payments)</option>
                </Select>
                {inputs.vanessaStartMode === 'month' && (
                  <Input aria-label="Vanessa start month" type="month" value={inputs.vanessaStart} onChange={(e) => patch({ vanessaStart: e.target.value })} />
                )}
              </div>
            </Field>
            <Field label="USD rate (£ per $)">
              <Input aria-label="USD rate" inputMode="decimal" placeholder="e.g. 0.74" value={inputs.fx} onChange={(e) => patch({ fx: e.target.value })} />
            </Field>
          </div>
        </details>
        {parsed.errors.length > 0 && (
          <ul role="alert" className="mt-3 list-disc pl-5 text-sm text-red-800">
            {parsed.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        {run && 'error' in run && <ErrorNote error={new Error(run.error)} />}
      </Card>

      <Card>
        <h2 className="mb-3 text-base font-semibold">Result</h2>
        {!changed ? (
          <p className="text-sm text-slate-600">Make a change above, or pick a quick scenario, to compare it with today&apos;s plan.</p>
        ) : scenario ? (
          <>
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-600">Hope&apos;s loans cleared</p>
                <p className="text-lg font-semibold">{scenario.summary.hopeCleared}</p>
                <p className="text-sm tabular-nums">
                  <Delta v={scenario.summary.hopeMonths - baseline.hopeMonths} money={false} unit=" months" />
                </p>
              </div>
              <div className="rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-600">Interest, both loans</p>
                <p className="text-lg font-semibold tabular-nums">
                  <Money value={scenario.summary.totalInterest} />
                </p>
                <p className="text-sm tabular-nums">
                  <Delta v={scenario.summary.totalInterest.minus(baseline.totalInterest).toNumber()} />
                </p>
              </div>
              <div className="rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-600">Total paid, both loans</p>
                <p className="text-lg font-semibold tabular-nums">
                  <Money value={scenario.summary.totalPaid} />
                </p>
                <p className="text-sm tabular-nums">
                  <Delta v={scenario.summary.totalPaid.minus(baseline.totalPaid).toNumber()} />
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm tabular-nums" aria-label="Today's plan compared with the what-if">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1"></th>
                    <th className="py-1 text-right">Today&apos;s plan</th>
                    <th className="py-1 text-right">What-if</th>
                    <th className="py-1 text-right">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-t border-slate-100">
                      <td className="py-1.5 pr-3">{r.label}</td>
                      <td className="py-1.5 text-right">{r.a}</td>
                      <td className="py-1.5 text-right font-medium">{r.b}</td>
                      <td className="py-1.5 text-right">{r.d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">Difference is the what-if minus today&apos;s plan: a figure in red brackets is lower than today.</p>

            <div className="mt-4 h-64" role="img" aria-label="Line chart comparing the combined student loan balance under today's plan and the what-if">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chart} margin={{ left: 8, right: 8 }}>
                  <CartesianGrid {...gridProps} />
                  <XAxis dataKey="month" {...axisProps} minTickGap={40} height={40} label={axisTitle('Month', 'x')} />
                  <YAxis tickFormatter={(v: number) => formatCompactGBP(v)} width={80} {...axisProps} axisLine={false} label={axisTitle('Pounds', 'y')} />
                  <Tooltip {...tooltipProps} />
                  <Legend {...legendProps} />
                  <Line type="monotone" dataKey="Today’s plan" stroke="#94a3b8" strokeDasharray="5 4" dot={false} />
                  <Line type="monotone" dataKey="What-if" stroke="var(--series-1)" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <form
              className="mt-4 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (!name.trim()) return
                save.mutate(
                  { name: name.trim(), assumptions: { type: 'student_loan', inputs } as never, results: asSaved(scenario.summary) as never },
                  {
                    onSuccess: () => {
                      setName('')
                      setShowSaved(true)
                    },
                  },
                )
              }}
            >
              <Field label="Save this what-if as a scenario">
                <Input aria-label="Scenario name" className="w-72" value={name} placeholder="e.g. £10k in June 2027" onChange={(e) => setName(e.target.value)} />
              </Field>
              <Button type="submit" disabled={!name.trim() || save.isPending}>
                Save scenario
              </Button>
            </form>
            <ErrorNote error={save.error} />
          </>
        ) : (
          <p className="text-sm text-slate-600">Fix the problems above to see the result.</p>
        )}
      </Card>

      <Card>
        <details>
          <summary className="cursor-pointer text-base font-semibold">What would a one-off payment save?</summary>
          <p className="mb-3 mt-2 text-sm text-slate-600">
            Interest saved across both loans, and months taken off Hope&apos;s loans, for a single payment on top of today&apos;s plan, split across both loans.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[32rem] text-sm tabular-nums" aria-label="Savings from a one-off payment">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="py-1">One-off amount</th>
                  {GRID_OFFSETS.map((o) => (
                    <th key={o} className="py-1 text-right">
                      {scheduleMonthLabel(start, o)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {grid.map((row) => (
                  <tr key={row[0]!.amount} className="border-t border-slate-100">
                    <td className="py-1.5">
                      <Money value={row[0]!.amount} />
                    </td>
                    {row.map((c) => (
                      <td key={c.month} className="py-1.5 text-right">
                        <Money value={c.interestSaved} />
                        <span className="block text-xs text-slate-500">{c.monthsSaved > 0 ? `${c.monthsSaved} month${c.monthsSaved === 1 ? '' : 's'} sooner` : 'same end date'}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Card>

      {savedList.length > 0 && (
        <Card className="overflow-x-auto">
          <details open={showSaved} onToggle={(e) => setShowSaved(e.currentTarget.open)}>
            <summary className="cursor-pointer text-base font-semibold">Saved scenarios ({savedList.length})</summary>
            <table className="mt-3 w-full min-w-[44rem] text-sm tabular-nums">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="py-1">Scenario</th>
                  <th className="py-1 text-right">Hope cleared</th>
                  <th className="py-1 text-right">Interest, both loans</th>
                  <th className="py-1 text-right">vs today&apos;s plan</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                <tr className="border-t border-slate-100 font-medium">
                  <td className="py-1.5">Today&apos;s plan</td>
                  <td className="py-1.5 text-right">{baseline.hopeCleared}</td>
                  <td className="py-1.5 text-right">
                    <Money value={baseline.totalInterest} />
                  </td>
                  <td />
                  <td />
                </tr>
                {savedList.map((s) => {
                  const r = s.results as unknown as SavedResults
                  const stored = (s.assumptions as unknown as { inputs: WhatIfInputs }).inputs
                  return (
                    <tr key={s.id} className="border-t border-slate-100">
                      <td className="py-1.5">{s.name}</td>
                      <td className="py-1.5 text-right">{r.hopeCleared}</td>
                      <td className="py-1.5 text-right">
                        <Money value={r.totalInterest} />
                      </td>
                      <td className="py-1.5 text-right">
                        <Delta v={r.totalInterest - baseline.totalInterest.toNumber()} />
                      </td>
                      <td className="py-1.5 text-right">
                        <Button size="sm" variant="outline" onClick={() => setInputs({ ...EMPTY_WHATIF, ...stored })}>
                          Load
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => del.mutate(s.id)}>
                          Delete
                        </Button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-slate-500">A scenario keeps the results it was saved with; load it to re-run it against today&apos;s balances. The comparison column uses today&apos;s plan as it is now.</p>
            <ErrorNote error={del.error} />
          </details>
        </Card>
      )}
    </>
  )
}
