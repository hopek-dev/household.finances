import { describe, expect, it } from 'vitest'
import { computeTax, TAX_2025_26 } from './tax'
import { bandAmounts, differsFromGovUk, missingTaxYears } from './taxBands'

const of = (salary: number) => {
  const r = computeTax(TAX_2025_26, { salary, bonus: 0 })
  const b = bandAmounts(TAX_2025_26, r)
  return [r.adjustedPersonalAllowance, b.basic, b.higher, b.additional, r.incomeTax.total, r.ni.total].map((d) => d.toNumber())
}

describe('the published rates applied to each person’s own pay', () => {
  // [personal allowance, at 20%, at 40%, at 45%, income tax, National Insurance]
  it('keeps the full allowance and only the basic rate on a modest salary', () => {
    expect(of(40000)).toEqual([12570, 27430, 0, 0, 5486, 2194.4])
    expect(of(10000)).toEqual([12570, 0, 0, 0, 0, 0])
  })
  it('reaches the higher rate above £50,270', () => {
    expect(of(60000)).toEqual([12570, 37700, 9730, 0, 11432, 3210.6])
  })
  it('tapers the allowance above £100,000 and drops it at £125,140', () => {
    expect(of(110000)).toEqual([7570, 37700, 64730, 0, 33432, 4210.6])
    expect(of(150000)).toEqual([0, 37700, 87440, 24860, 53703, 5010.6])
  })
  it('notices stored figures that differ from GOV.UK', () => {
    expect(differsFromGovUk(2026, TAX_2025_26)).toEqual([])
    expect(differsFromGovUk(2026, { ...TAX_2025_26, personalAllowance: 0 })).toEqual(['personalAllowance'])
    expect(differsFromGovUk(2030, { ...TAX_2025_26, personalAllowance: 0 })).toEqual([])
  })
})

describe('rates not yet added', () => {
  const rows = [{ start_year: 2025 }, { start_year: 2026 }]
  it('says which months fall back, and to which year', () => {
    expect(missingTaxYears(rows, 2026)).toEqual([])
    expect(missingTaxYears(rows, 2027)).toEqual([{ year: 2027, uses: 2026, months: 'April to December 2027' }])
    expect(missingTaxYears(rows, 2028).map((m) => [m.year, m.uses])).toEqual([[2027, 2026], [2028, 2026]])
  })
  it('stays quiet when there is nothing to fall back to', () => {
    expect(missingTaxYears([], 2027)).toEqual([])
    expect(missingTaxYears(rows, 2025)).toEqual([])
  })
})

