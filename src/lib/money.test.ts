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
  it('is always in thousands to two places, with negatives bracketed', () => {
    expect([740, 6050, 250000, 1_234_567, 0].map(formatCompactGBP)).toEqual(['£0.74k', '£6.05k', '£250.00k', '£1,234.57k', '£0.00k'])
    expect([-300000, -1932.5, -1].map(formatCompactGBP)).toEqual(['(£300.00k)', '(£1.93k)', '£0.00k'])
  })
})
