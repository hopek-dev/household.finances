import { Trend } from '@/components/charts'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableDate, EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { today, useAssumptionRows, useCurveInputs, useRates, useSaveCurveInputs, useSetAssumption, useUpdateZeroRate, useZeroRates } from '@/lib/data'
import { convertStream, currentAssumptions, forwardRate, type ZeroRate } from '@/lib/finance'
import { Percent, Signed } from '@/components/ui/money'
import { money } from '@/lib/money'

/** Number with thousands separators and fixed decimals; negatives in brackets. */
const fmt = (d: { toFixed: (n: number) => string }, dp = 2) => {
  const n = Number(d.toFixed(dp))
  const text = Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })
  return n < 0 ? `(${text})` : text
}

/** Month number to hand-set forward rate, from the stored JSON; bad entries are ignored. */
function parseForwards(text: unknown): Record<number, number> {
  try {
    const raw = JSON.parse(typeof text === 'string' && text !== '' ? text : '{}') as Record<string, unknown>
    return Object.fromEntries(Object.entries(raw).filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0))
  } catch {
    return {}
  }
}

/** GBPUSD forward-rate tool: covered interest parity from zero rates, applied to a monthly stream (workbook "GBPUSD Curve"). */
export function GbpUsdTool() {
  const inputs = useCurveInputs()
  const zero = useZeroRates()
  const { rates } = useRates()
  const saveInputs = useSaveCurveInputs()
  const saveZero = useUpdateZeroRate()
  const assumptionRows = useAssumptionRows()
  const setAssumption = useSetAssumption()
  const [showAll, setShowAll] = useState(false)

  const error = inputs.error ?? zero.error ?? assumptionRows.error
  if (inputs.isLoading || zero.isLoading || assumptionRows.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />
  const c = inputs.data
  if (!c) return null

  // D5: one FX table. The spot is the live USD rate (USD per GBP = 1 / GBP-per-USD) unless one has been saved here.
  // Hand-set spot and forward rates are kept as assumptions (0 = no spot override).
  const saved = currentAssumptions(assumptionRows.data ?? [], today())
  const typed = Number(saved.get('gbpusd_spot_override') ?? 0) > 0 ? money(Number(saved.get('gbpusd_spot_override'))) : null
  const live = rates.USD ? money(1).div(rates.USD.rate) : null
  const spot = typed ?? live ?? money(c.spot)
  const forwards = parseForwards(saved.get('gbpusd_forward_overrides'))
  const setSpot = (v: number) => setAssumption.mutate({ key: 'gbpusd_spot_override', value_type: 'amount', value_numeric: v, notes: 'GBPUSD tool spot set by hand' })
  const setForward = (month: number, v: number | null) => {
    const next = { ...forwards }
    if (v === null) delete next[month]
    else next[month] = v
    setAssumption.mutate({ key: 'gbpusd_forward_overrides', value_type: 'text', value_text: JSON.stringify(next), notes: 'GBPUSD forward rates set by hand' })
  }
  const curve: ZeroRate[] = (zero.data ?? []).map((z) => ({ tenor: z.years, gbp: z.gbp_rate, usd: z.usd_rate }))
  const toUsd = c.direction === 'GBP->USD'

  let result: ReturnType<typeof convertStream> | null = null
  let problem: unknown = null
  try {
    result = convertStream({
      spot,
      curve,
      direction: toUsd ? 'GBP_TO_USD' : 'USD_TO_GBP',
      amountPerMonth: c.amount_per_month,
      firstMonth: c.first_month,
      lastMonth: c.last_month,
      forwardOverrides: forwards,
    })
  } catch (e) {
    problem = e
  }
  const [from, to] = toUsd ? ['GBP', 'USD'] : ['USD', 'GBP']
  const forwardAt = (m: number) => (forwards[m] !== undefined ? money(forwards[m]) : forwardRate(spot, curve, m))

  return (
    <Card>
      <h2 className="mb-1 font-semibold">GBPUSD forward conversion</h2>
      <p className="mb-3 text-sm text-slate-600">
        What a regular {from} to {to} transfer would convert at, if each month used the forward rate (spot × e^((USD rate − GBP rate) × years), zero rates interpolated linearly). The spot, any month&apos;s forward rate and the zero rates can all be typed over.
      </p>
      <ErrorNote error={saveInputs.error ?? saveZero.error ?? setAssumption.error ?? problem} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-slate-700">Spot (USD per GBP){typed ? ' — set by you' : live ? ' — live from FX' : ''}</span>
          <EditableNumber label="Spot (USD per GBP)" value={Number(spot.toFixed(4))} onSave={(v) => v > 0 && setSpot(v)} />
          {typed && (
            <Button className="self-start" variant="ghost" size="sm" onClick={() => setSpot(0)}>
              Use the live spot again
            </Button>
          )}
        </div>
        <Field label="Direction">
          <Select aria-label="Direction" value={c.direction} onChange={(e) => saveInputs.mutate({ ...c, direction: e.target.value })}>
            <option value="GBP->USD">GBP → USD</option>
            <option value="USD->GBP">USD → GBP</option>
          </Select>
        </Field>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-slate-700">Amount per month ({from})</span>
          <EditableNumber label="Amount per month" value={c.amount_per_month} onSave={(v) => saveInputs.mutate({ ...c, amount_per_month: v })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-slate-700">First month</span>
          <EditableNumber label="First month" value={c.first_month} className="w-16" onSave={(v) => saveInputs.mutate({ ...c, first_month: Math.max(1, Math.round(v)) })} />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-slate-700">Last month</span>
          <EditableNumber label="Last month" value={c.last_month} className="w-16" onSave={(v) => saveInputs.mutate({ ...c, last_month: Math.max(c.first_month, Math.round(v)) })} />
        </label>
      </div>

      {result && (
        <>
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [`Paid (${from})`, <Signed key="p">{fmt(result.totalPaid)}</Signed>],
              [`Received (${to})`, <Signed key="r">{fmt(result.totalReceived)}</Signed>],
              ['Average effective rate', <Signed key="a">{fmt(result.averageEffectiveRate, 4)}</Signed>],
              [
                `Against converting at spot`,
                <span key="d">
                  <Signed>{fmt(result.differenceVsSpot)}</Signed> {to}, <Percent value={result.differencePctVsSpot} decimals={2} />
                </span>,
              ],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-md border border-slate-200 p-3">
                <p className="text-xs text-slate-600">{label}</p>
                <p className="text-lg font-semibold tabular-nums">{value}</p>
              </div>
            ))}
          </div>
          <p className="mb-2 text-sm text-slate-600">
            Spot {fmt(spot, 4)}. Forward at month 12: {fmt(forwardAt(12), 4)}; at month 60: {fmt(forwardAt(60), 4)}.
          </p>
          <div className="mb-4">
            <h3 className="mb-1 text-sm font-semibold">Forward curve</h3>
            <Trend
              data={result.rows.map((r) => ({ month: r.month, forward: Number(r.forward.toFixed(4)), spot: Number(spot.toFixed(4)) }))}
              x="month"
              xTitle="Months ahead"
              yTitle="USD per GBP"
              format={(v) => v.toFixed(4)}
              series={[
                { key: 'forward', name: 'Forward rate' },
                { key: 'spot', name: 'Spot today', color: '#94a3b8', dashed: true },
              ]}
              label="Line chart of the forward rate for each month against today's spot"
              height={260}
            />
          </div>
          <details open={showAll} onToggle={(e) => setShowAll(e.currentTarget.open)}>
            <summary className="cursor-pointer text-sm font-medium">Forward rates month by month (editable)</summary>
            <table className="mt-2 w-full max-w-xl text-sm tabular-nums">
              <thead>
                <tr className="text-left text-slate-600">
                  <th className="py-1">Month</th>
                  <th className="py-1 text-right">Forward rate</th>
                  <th className="py-1 text-right">Received ({to})</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={r.month} className="border-t border-slate-100">
                    <td className="py-1">{r.month}</td>
                    <td className="py-1 text-right">
                      <span className="inline-flex items-center gap-1">
                        <EditableNumber label={`Forward rate month ${r.month}`} value={Number(r.forward.toFixed(4))} className="w-24" onSave={(v) => v > 0 && setForward(r.month, v)} />
                        {forwards[r.month] !== undefined && (
                          <Button size="sm" variant="ghost" aria-label={`Reset the forward rate for month ${r.month}`} onClick={() => setForward(r.month, null)}>
                            Reset
                          </Button>
                        )}
                      </span>
                    </td>
                    <td className="py-1 text-right">{fmt(r.received)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}

      <details className="mt-4" open>
        <summary className="cursor-pointer text-sm font-medium">Zero rates (continuously compounded, per year)</summary>
        <table className="mt-2 text-sm">
          <thead>
            <tr className="text-left text-slate-600">
              <th className="py-1 pr-4">Tenor</th>
              <th className="py-1 pr-4">GBP</th>
              <th className="py-1">USD</th>
            </tr>
          </thead>
          <tbody>
            {(zero.data ?? []).map((z) => (
              <tr key={z.id} className="border-t border-slate-100">
                <td className="py-1 pr-4">{z.tenor}</td>
                <td className="py-1 pr-4">
                  <EditableNumber label={`${z.tenor} GBP rate`} value={z.gbp_rate} percent className="w-20" onSave={(v) => saveZero.mutate({ id: z.id, gbp_rate: v, usd_rate: z.usd_rate })} />
                </td>
                <td className="py-1">
                  <EditableNumber label={`${z.tenor} USD rate`} value={z.usd_rate} percent className="w-20" onSave={(v) => saveZero.mutate({ id: z.id, gbp_rate: z.gbp_rate, usd_rate: v })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 flex items-center gap-2 text-sm">
          <span className="text-slate-700">Rates quoted on</span>
          <EditableDate label="Zero rates quoted on" value={c.valuation_date} onSave={(v) => saveInputs.mutate({ ...c, valuation_date: v })} />
        </div>
      </details>
    </Card>
  )
}
