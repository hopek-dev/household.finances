import { describe, expect, it } from 'vitest'
import { periodRange } from './date-range'

const payday = { rules: [{ from: '2026-01', day: 26 }], starts: {} }
const none = { from: '', to: '' }

describe('transaction date ranges', () => {
  it('follows the household month and counts back in days', () => {
    expect(periodRange('month', '2026-11-29', payday, none)).toEqual({ from: '2026-11-26', to: '2026-12-25' })
    expect(periodRange('lastMonth', '2026-11-29', payday, none)).toEqual({ from: '2026-10-26', to: '2026-11-25' })
    expect(periodRange('30', '2026-11-29', payday, none)).toEqual({ from: '2026-10-31', to: '2026-11-29' })
    expect(periodRange('year', '2026-11-29', payday, none)).toEqual({ from: '2026-01-01', to: '2026-11-29' })
    expect(periodRange('all', '2026-11-29', payday, none)).toEqual({})
  })
  it('takes a custom range with either end open, either way round', () => {
    expect(periodRange('custom', '2026-11-29', payday, { from: '2026-03-10', to: '2026-02-01' })).toEqual({ from: '2026-02-01', to: '2026-03-10' })
    expect(periodRange('custom', '2026-11-29', payday, { from: '2026-03-10', to: '' })).toEqual({ from: '2026-03-10' })
  })
})
