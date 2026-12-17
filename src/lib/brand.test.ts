import { describe, expect, it } from 'vitest'
import { brandFor } from './brand'

describe('account card colours', () => {
  it('uses the provider where it is known, the specific card before the issuer', () => {
    expect(brandFor({ name: 'Monzo - Joint', type: 'cash' }).background).toContain('#ff6a5c')
    expect(brandFor({ name: 'British Airways American Express', type: 'liability' }).background).toContain('#2b86e6')
    expect(brandFor({ name: 'American Express Preferred Rewards', type: 'liability' }).background).toContain('#b79f55')
    expect(brandFor({ name: 'Savings', type: 'cash', provider: 'Wise' }).dark).toBe(true)
  })
  it('falls back to the kind of account', () => {
    expect(brandFor({ name: 'Rainy day', type: 'cash' }).background).toContain('#0fb59d')
    expect(brandFor({ name: 'Rainy day', type: 'nonsense' }).background).toContain('#0fb59d')
  })
  it('makes a short mark from the name without its prefix', () => {
    expect(brandFor({ name: 'Pension - BofA', type: 'pension' }).mark).toBe('BO')
    expect(brandFor({ name: 'Stocks & Shares ISA - Hope', type: 'stocks_shares' }).mark).toBe('SS')
    expect(brandFor({ name: 'Wise USD', type: 'cash' }).mark).toBe('WU')
  })
})
