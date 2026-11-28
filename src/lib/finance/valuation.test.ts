import { describe, expect, it } from 'vitest'
import { summariseNetWorth } from './networth'
import { currentRates, isStale, latestSnapshots, rateTable, toBalances, valueAccounts, type AccountRow } from './valuation'

describe('currentRates', () => {
  it('takes the most recent rate, and the latest override over any automatic rate', () => {
    const r = currentRates([
      { currency: 'USD', rate_to_gbp: 0.74, as_of: '2026-08-01', is_override: false },
      { currency: 'USD', rate_to_gbp: 0.75, as_of: '2026-08-13', is_override: false },
      { currency: 'GHS', rate_to_gbp: 0.066, as_of: '2026-07-01', is_override: true },
      { currency: 'GHS', rate_to_gbp: 0.07, as_of: '2026-08-13', is_override: false },
    ])
    expect(r.USD?.rate.toNumber()).toBe(0.75)
    expect(r.GHS?.rate.toNumber()).toBe(0.066)
    expect(r.GHS?.isOverride).toBe(true)
    expect(r.GBP?.rate.toNumber()).toBe(1)
  })
})

describe('latestSnapshots', () => {
  it('keeps the newest snapshot per account', () => {
    const m = latestSnapshots([
      { account_id: 'a', as_of_date: '2026-01-01', native_value: 1 },
      { account_id: 'a', as_of_date: '2026-03-01', native_value: 3 },
      { account_id: 'b', as_of_date: '2026-02-01', native_value: 2 },
    ])
    expect(m.get('a')?.native_value).toBe(3)
    expect(m.size).toBe(2)
  })
})

describe('isStale', () => {
  it('flags missing and old dates', () => {
    expect(isStale(null, '2026-11-28', 30)).toBe(true)
    expect(isStale('2026-10-29', '2026-11-28', 30)).toBe(false)
    expect(isStale('2026-10-28', '2026-11-28', 30)).toBe(true)
  })
})

describe('valueAccounts', () => {
  const acc = (id: string, type: AccountRow['type'], currency = 'GBP', is_active = true): AccountRow => ({
    id,
    name: id,
    owner: 'Joint',
    type,
    currency,
    is_active,
  })
  const rates = currentRates([{ currency: 'USD', rate_to_gbp: 0.5, as_of: '2026-11-01', is_override: false }])

  it('revalues the latest snapshot at the current rate and signs liabilities', () => {
    const v = valueAccounts(
      [acc('cash', 'cash'), acc('loan', 'liability', 'USD'), acc('empty', 'cash')],
      [
        { account_id: 'cash', as_of_date: '2026-11-01', native_value: 100 },
        { account_id: 'loan', as_of_date: '2026-11-01', native_value: 40 },
      ],
      rates,
    )
    expect(v[0]?.gbp?.toNumber()).toBe(100)
    expect(v[1]?.gbp?.toNumber()).toBe(20)
    expect(v[1]?.signedGbp?.toNumber()).toBe(-20)
    expect(v[2]?.gbp).toBeNull()
  })

  it('feeds net worth and skips inactive or unvalued accounts', () => {
    const v = valueAccounts(
      [acc('cash', 'cash'), acc('loan', 'liability', 'USD'), acc('old', 'cash', 'GBP', false), acc('empty', 'cash')],
      [
        { account_id: 'cash', as_of_date: '2026-11-01', native_value: 100 },
        { account_id: 'loan', as_of_date: '2026-11-01', native_value: 40 },
        { account_id: 'old', as_of_date: '2026-11-01', native_value: 999 },
      ],
      rates,
    )
    expect(summariseNetWorth(toBalances(v), rateTable(rates)).netWorth.toNumber()).toBe(80)
  })
})
