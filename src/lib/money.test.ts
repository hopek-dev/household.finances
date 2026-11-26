import { describe, expect, it } from 'vitest'
import { formatGBP, money } from './money'

describe('money', () => {
  it('sums without float drift', () => {
    expect(money('0.1').plus('0.2').toString()).toBe('0.3')
  })
  it('formats in UK style', () => {
    expect(formatGBP('257676.8761')).toBe('£257,676.88')
    expect(formatGBP(-5)).toBe('-£5.00')
  })
})
