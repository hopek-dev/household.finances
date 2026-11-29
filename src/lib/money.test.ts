import { describe, expect, it } from 'vitest'
import { formatCompactGBP, formatGBP, formatMoney, formatNumber, formatPercent, isNegative, money } from './money'

describe('money', () => {
  it('sums without float drift', () => {
    expect(money('0.1').plus('0.2').toString()).toBe('0.3')
  })
  it('formats in UK style', () => {
    expect(formatGBP('257676.8761')).toBe('£257,676.88')
    expect(formatGBP(-5)).toBe('(£5.00)')
  })
})

describe('negative figures', () => {
  it('shows negatives in brackets in any currency, positives plainly', () => {
    expect(formatGBP(-1234.5)).toBe('(£1,234.50)')
    expect(formatGBP(1234.5)).toBe('£1,234.50')
    expect(formatMoney(-131645.05, 'USD')).toBe('(US$131,645.05)')
    expect(formatMoney('-0.5', 'GBP')).toBe('(£0.50)')
  })

  it('does not treat a value that displays as zero as negative', () => {
    expect(isNegative(-0.004)).toBe(false)
    expect(formatGBP(-0.004)).toBe('£0.00')
    expect(isNegative(-0.006)).toBe(true) // displays as (£0.01)
    expect(formatGBP(-0.006)).toBe('(£0.01)')
  })

  it('can drop zero cents for dense grids, keeping real cents', () => {
    expect(formatMoney(1200, 'GBP', { dropZeroCents: true })).toBe('£1,200')
    expect(formatMoney(-1200, 'GBP', { dropZeroCents: true })).toBe('(£1,200)')
    expect(formatMoney(1200.5, 'GBP', { dropZeroCents: true })).toBe('£1,200.50')
  })

  it('formats plain numbers and percentages the same way', () => {
    expect(formatNumber(12.5)).toBe('12.50')
    expect(formatNumber(-12.5)).toBe('(12.50)')
    expect(formatNumber(-0.001)).toBe('0.00')
    expect(formatPercent(0.0512)).toBe('5.1%')
    expect(formatPercent(-0.02)).toBe('(2.0%)')
    expect(formatPercent(0.04882, 3)).toBe('4.882%')
  })
})

describe('chart axis amounts', () => {
  it('shortens and brackets negatives', () => {
    expect(formatCompactGBP(250000)).toBe('£250k')
    expect(formatCompactGBP(-300000)).toBe('(£300k)')
    expect(formatCompactGBP(1_234_567)).toBe('£1.2m')
    expect(formatCompactGBP(-2_500_000)).toBe('(£2.5m)')
    expect(formatCompactGBP(0)).toBe('£0')
  })
  it('shows the actual figure below £10,000', () => {
    expect([6050, 950.5, -1932.5, 9999.99].map(formatCompactGBP)).toEqual(['£6,050', '£950.50', '(£1,932.50)', '£9,999.99'])
    expect([10000, 9999.999, -10400].map(formatCompactGBP)).toEqual(['£10k', '£10k', '(£10k)'])
    expect(formatCompactGBP(-0.001)).toBe('£0')
  })
})
