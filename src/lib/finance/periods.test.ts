import { describe, expect, it } from 'vitest'
import { CALENDAR_MONTHS, monthOfDate, parseMonthConfig, periodEnd, periodStart, periodStatus, type MonthConfig } from './periods'

const payday: MonthConfig = { rules: [{ from: '2026-05', day: 26 }], starts: {} }

describe('month periods', () => {
  it('runs November from 26 October to 25 November with a start day of 26', () => {
    expect(periodStart('2026-11', payday)).toBe('2026-10-26')
    expect(periodEnd('2026-11', payday)).toBe('2026-11-25')
    expect(monthOfDate('2026-10-30', payday)).toBe('2026-11')
    expect(monthOfDate('2026-10-25', payday)).toBe('2026-10')
    expect(monthOfDate('2026-11-26', payday)).toBe('2026-12')
    expect(monthOfDate('2026-12-31', payday)).toBe('2027-01')
  })
  it('is the calendar month without rules, and for months before the first rule', () => {
    expect([periodStart('2026-02', CALENDAR_MONTHS), periodEnd('2026-02', CALENDAR_MONTHS)]).toEqual(['2026-02-01', '2026-02-28'])
    expect(periodStart('2026-04', payday)).toBe('2026-04-01')
    expect(periodEnd('2026-04', payday)).toBe('2026-04-25')
  })
  it('changes with a new rule without gaps or overlaps, and takes one-off start dates', () => {
    const cfg: MonthConfig = { rules: [...payday.rules, { from: '2026-12', day: 5 }], starts: { '2026-10': '2026-09-24' } }
    expect([periodStart('2026-11', cfg), periodEnd('2026-11', cfg)]).toEqual(['2026-10-26', '2026-12-04'])
    expect(periodStart('2026-12', cfg)).toBe('2026-12-05')
    expect(periodEnd('2026-09', cfg)).toBe('2026-09-23')
    expect(monthOfDate('2026-09-24', cfg)).toBe('2026-10')
  })
  it('clamps a start day to short months and knows whether a month has finished', () => {
    expect(periodStart('2027-03', { rules: [{ from: '2027-01', day: 31 }], starts: {} })).toBe('2027-02-28')
    expect(periodStatus('2026-11', payday, '2026-11-25')).toBe('current')
    expect(periodStatus('2026-11', payday, '2026-11-26')).toBe('complete')
    expect(periodStatus('2027-01', payday, '2026-11-29')).toBe('future')
  })
  it('ignores bad stored values', () => {
    expect(parseMonthConfig('nope')).toEqual(CALENDAR_MONTHS)
    expect(parseMonthConfig('{"rules":[{"from":"2026-05","day":40},{"from":"2026-06","day":26}],"starts":{"x":"y"}}')).toEqual({ rules: [{ from: '2026-06', day: 26 }], starts: {} })
  })
})
