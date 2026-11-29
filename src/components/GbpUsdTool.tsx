import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableNumber } from '@/components/ui/editable'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useCurveInputs, useRates, useSaveCurveInputs, useUpdateZeroRate, useZeroRates } from '@/lib/data'
import { convertStream, forwardRate, type ZeroRate } from '@/lib/finance'
import { Percent, Signed } from '@/components/ui/money'
import { money } from '@/lib/money'

/** Number with thousands separators and fixed decimals; negatives in brackets. */
const fmt = (d: { toFixed: (n: number) => string }, dp = 2) => {
  const n = Number(d.toFixed(dp))
  const text = Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp })
  return n < 0 ? `(${text})` : text
}

/** GBPUSD forward-rate tool: covered interest parity from zero rates, applied to a monthly stream (workbook "GBPUSD Curve"). */
export function GbpUsdTool() {
  const inputs = useCurveInputs()
  const zero = useZeroRates()
  const { rates } = useRates()
  const saveInputs = useSaveCurveInputs()
  const saveZero = useUpdateZeroRate()
  const [override, setOverride] = useState('')
  const [showAll, setShowAll] = useState(false)

  const error = inputs.error ?? zero.error
  if (inputs.isLoading || zero.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />
  const c = inputs.data
  if (!c) return null

  // D5: one FX table. The spot defaults to the live USD rate (USD per GBP = 1 / GBP-per-USD); a typed spot overrides it.
  const live = rates.USD ? money(1).div(rates.USD.rate) : null
  const typed = override.trim() !== '' && Number.isFinite(Number(override)) && Number(override) > 0 ? money(override) : null
  const spot = typed ?? live ?? money(c.spot)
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
    })
  } catch (e) {
    problem = e
  }
  const [from, to] = toUsd ? ['GBP', 'USD'] : ['USD', 'GBP']
  const valuation = format(parseISO(c.valuation_date), 'dd MMM yyyy')

  return (
    <Card>
      <h2 className="mb-1 font-semibold">GBPUSD forward conversion</h2>
      <p className="mb-3 text-sm text-slate-600">
        What a regular {from} to {to} transfer would convert at, if each month used the forward rate (spot × e^((USD rate − GBP rate) × years), zero rates interpolated linearly). Zero rates
        were last set for {valuation}; update them from current quotes.
      </p>
      <ErrorNote error={saveInputs.error ?? saveZero.error ?? problem} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label={`Spot (USD per GBP)${typed ? ' — typed' : live ? ' — live from FX' : ''}`}>
          <Input inputMode="decimal" placeholder={live ? live.toFixed(4) : String(c.spot)} value={override} onChange={(e) => setOverride(e.target.value)} />
        </Field>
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
            Spot {fmt(spot, 4)}. Forward at month 12: {fmt(forwardRate(spot, curve, 12), 4)}; at month 60: {fmt(forwardRate(spot, curve, 60), 4)}.
          </p>
          <details open={showAll} onToggle={(e) => setShowAll(e.currentTarget.open)}>
            <summary className="cursor-pointer text-sm font-medium">Month by month</summary>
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
                    <td className="py-1 text-right">{fmt(r.forward, 4)}</td>
                    <td className="py-1 text-right">{fmt(r.received)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}

      <details className="mt-4">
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
        <Button className="mt-2" variant="ghost" size="sm" onClick={() => setOverride('')} disabled={override === ''}>
          Use the live spot again
        </Button>
      </details>
    </Card>
  )
}
