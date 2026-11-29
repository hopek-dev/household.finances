import { describe, expect, it } from 'vitest'
import { money } from '@/lib/money'
import { categoryOutlook, DEFAULT_FORECAST, parseForecastOverrides, parseForecastSettings, type OutlookInput } from './forecast'

const base: OutlookInput = {
  kind: 'expense',
  planAnnual: 1200,
  months: ['2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'],
  completed: ['2026-05', '2026-06', '2026-07', '2026-08'],
  dataMonths: ['2026-05', '2026-06', '2026-07', '2026-08'],
  actuals: new Map([
    ['2026-05', money(999)],
    ['2026-06', money(60)],
    ['2026-07', money(90)],
    ['2026-08', money(150)],
  ]),
  settings: DEFAULT_FORECAST,
  overrides: {},
}
const values = (i: Partial<OutlookInput>) => [...categoryOutlook({ ...base, ...i }).values()].map((c) => c.value.toNumber())

describe('categoryOutlook', () => {
  it('shows actuals for finished months and the budget for the rest', () => {
    expect(values({})).toEqual([999, 60, 90, 150, 100, 100])
    expect([...categoryOutlook(base).values()].map((c) => c.source)).toEqual(['actual', 'actual', 'actual', 'actual', 'forecast', 'forecast'])
  })
  it('can project from recent actuals, with a percentage change', () => {
    expect(values({ settings: { basis: 'last3', incomePct: 0, expensePct: 0.1 } }).slice(4)).toEqual([110, 110])
    expect(values({ settings: { basis: 'last', incomePct: 0, expensePct: 0 } }).slice(4)).toEqual([150, 150])
    expect(values({ settings: { basis: 'last3', incomePct: 0, expensePct: 0 }, dataMonths: [] }).slice(4)).toEqual([100, 100])
  })
  it('lets a typed forecast win, and never forecasts below what has already happened', () => {
    expect(values({ overrides: { '2026-10': 5 } }).slice(4)).toEqual([100, 5])
    expect(values({ actuals: new Map([['2026-09', money(400)]]) }).slice(4)).toEqual([400, 100])
  })
  it('puts a once-a-year amount in its pay month', () => {
    expect(values({ kind: 'income', payMonth: 10 }).slice(4)).toEqual([0, 1200])
  })
  it('ignores bad stored values', () => {
    expect(parseForecastSettings('nonsense')).toEqual(DEFAULT_FORECAST)
    expect(parseForecastSettings('{"basis":"x","incomePct":"2","expensePct":0.03}')).toEqual({ basis: 'budget', incomePct: 0, expensePct: 0.03 })
    expect(parseForecastOverrides('{"a|2026-10":5,"b":"x"}')).toEqual({ 'a|2026-10': 5 })
  })
})
