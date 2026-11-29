import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

export interface ZeroRate {
  /** Tenor in years. */
  tenor: number
  /** Continuously compounded annual zero rate, as a fraction. */
  gbp: MoneyInput
  usd: MoneyInput
}

/** Linear interpolation of a zero rate with flat extrapolation at both ends (GBPUSD Curve!F). */
export function interpolateRate(curve: ZeroRate[], currency: 'gbp' | 'usd', years: number): Decimal {
  const points = [...curve].sort((x, y) => x.tenor - y.tenor)
  const first = points[0]
  const last = points[points.length - 1]
  if (!first || !last) throw new Error('Zero-rate curve is empty')
  const t = Math.max(years, first.tenor)
  let idx = 0
  for (let k = 0; k < points.length; k++) if (points[k]!.tenor <= t) idx = k
  const lo = points[idx]!
  if (idx === points.length - 1) return money(lo[currency])
  const hi = points[idx + 1]!
  return money(lo[currency]).plus(money(hi[currency]).minus(lo[currency]).times(t - lo.tenor).div(hi.tenor - lo.tenor))
}

/** Covered-interest-parity forward: spot x exp((rUSD - rGBP) x T), continuous compounding. */
export function forwardRate(spot: MoneyInput, curve: ZeroRate[], months: number): Decimal {
  if (months === 0) return money(spot)
  const t = months / 12
  const diff = interpolateRate(curve, 'usd', t).minus(interpolateRate(curve, 'gbp', t))
  return money(spot).times(diff.times(t).exp())
}

export interface FxStreamInput {
  spot: MoneyInput
  curve: ZeroRate[]
  direction: 'GBP_TO_USD' | 'USD_TO_GBP'
  amountPerMonth: MoneyInput
  firstMonth: number
  lastMonth: number
  /** Forward rates typed by hand for particular months; they replace the curve's rate. */
  forwardOverrides?: Record<number, MoneyInput>
}

export interface FxStreamResult {
  rows: { month: number; forward: Decimal; paid: Decimal; received: Decimal }[]
  totalPaid: Decimal
  totalReceived: Decimal
  /** Received / paid for GBP to USD; paid / received for USD to GBP (a USD-per-GBP rate either way). */
  averageEffectiveRate: Decimal
  receivedAtSpot: Decimal
  /** Difference in the received currency against converting everything at spot. */
  differenceVsSpot: Decimal
  differencePctVsSpot: Decimal
}

/** Converts a monthly stream of one currency at each month's forward rate (GBPUSD Curve rows 26+). */
export function convertStream(input: FxStreamInput): FxStreamResult {
  const toUsd = input.direction === 'GBP_TO_USD'
  const rows: FxStreamResult['rows'] = []
  for (let m = input.firstMonth; m <= input.lastMonth; m++) {
    const typed = input.forwardOverrides?.[m]
    const forward = typed !== undefined ? money(typed) : forwardRate(input.spot, input.curve, m)
    const paid = money(input.amountPerMonth)
    rows.push({ month: m, forward, paid, received: toUsd ? paid.times(forward) : paid.div(forward) })
  }
  const totalPaid = rows.reduce((a, r) => a.plus(r.paid), money(0))
  const totalReceived = rows.reduce((a, r) => a.plus(r.received), money(0))
  const receivedAtSpot = toUsd ? totalPaid.times(input.spot) : totalPaid.div(input.spot)
  const differenceVsSpot = totalReceived.minus(receivedAtSpot)
  return {
    rows,
    totalPaid,
    totalReceived,
    averageEffectiveRate: toUsd ? totalReceived.div(totalPaid) : totalPaid.div(totalReceived),
    receivedAtSpot,
    differenceVsSpot,
    differencePctVsSpot: differenceVsSpot.div(receivedAtSpot),
  }
}
