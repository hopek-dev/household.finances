import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

/** What the months that have not finished yet are projected from. */
export type ForecastBasis = 'budget' | 'last3' | 'last'

export interface ForecastSettings {
  basis: ForecastBasis
  /** Change applied to forecast months, as a fraction (0.03 = +3%). */
  incomePct: number
  expensePct: number
}

export const DEFAULT_FORECAST: ForecastSettings = { basis: 'budget', incomePct: 0, expensePct: 0 }

const parseJson = (text: unknown): Record<string, unknown> => {
  if (typeof text !== 'string' || text === '') return {}
  try {
    const v: unknown = JSON.parse(text)
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

/** The `budget_forecast_settings` assumption (JSON); anything missing or bad falls back to the default. */
export function parseForecastSettings(text: unknown): ForecastSettings {
  const v = parseJson(text)
  const pct = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) && x > -1 ? x : 0)
  const basis = v.basis === 'last3' || v.basis === 'last' ? v.basis : 'budget'
  return { basis, incomePct: pct(v.incomePct), expensePct: pct(v.expensePct) }
}

/** The `budget_forecast_overrides` assumption: JSON of "categoryId|YYYY-MM" to a hand-typed forecast. */
export function parseForecastOverrides(text: unknown): Record<string, number> {
  return Object.fromEntries(Object.entries(parseJson(text)).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1])))
}

export interface OutlookInput {
  kind: 'income' | 'expense'
  planAnnual: MoneyInput
  /** The budget year's months, YYYY-MM. */
  months: string[]
  /** Months that have finished: these show actuals. */
  completed: string[]
  /** Finished months that have any actual data at all (used for the run-rate bases). */
  dataMonths: string[]
  actuals: Map<string, Decimal>
  settings: ForecastSettings
  /** Hand-typed forecasts for this category, by month. */
  overrides: Record<string, number>
  /** Calendar month (1-12) a once-a-year amount such as a bonus is paid in. */
  payMonth?: number | null
  /** A linked line's own month-by-month amounts; they are the forecast, whatever the basis. */
  schedule?: Map<string, Decimal>
}

export interface OutlookCell {
  value: Decimal
  source: 'actual' | 'forecast' | 'override'
}

/**
 * Actuals for finished months and a forecast for the rest. A hand-typed forecast wins. Otherwise the basis (budget,
 * average of the last three months with data, or the last such month) is adjusted by the percentage; a once-a-year
 * amount lands in its pay month. The current month's forecast is never below what has already happened in it.
 */
export function categoryOutlook(i: OutlookInput): Map<string, OutlookCell> {
  const pct = money(i.kind === 'income' ? i.settings.incomePct : i.settings.expensePct).plus(1)
  const recent = i.dataMonths.slice(i.settings.basis === 'last' ? -1 : -3)
  const runRate =
    i.settings.basis !== 'budget' && recent.length > 0 ? recent.reduce((a, m) => a.plus(i.actuals.get(m) ?? 0), money(0)).div(recent.length) : null

  return new Map(
    i.months.map((m): [string, OutlookCell] => {
      const actual = i.actuals.get(m)
      if (i.completed.includes(m)) return [m, { value: actual ?? money(0), source: 'actual' }]
      const typed = i.overrides[m]
      if (typed !== undefined) return [m, { value: actual ? Decimal.max(typed, actual) : money(typed), source: 'override' }]
      const base = i.schedule
        ? (i.schedule.get(m) ?? money(0))
        : i.payMonth
          ? money(Number(m.slice(5, 7)) === i.payMonth ? i.planAnnual : 0)
          : (runRate ?? money(i.planAnnual).div(12))
      // A schedule is a commitment worked out elsewhere, so the percentage change does not apply to it.
      const projected = i.schedule ? base : base.times(pct)
      return [m, { value: actual ? Decimal.max(projected, actual) : projected, source: 'forecast' }]
    }),
  )
}
