import { describe, expect, it } from 'vitest'
import { convertStream } from './fxCurve'

describe('hand-set forward rates', () => {
  it('replace the curve only for the months they name', () => {
    const base = { spot: 1.35, curve: [{ tenor: 1, gbp: 0.04, usd: 0.04 }], direction: 'GBP_TO_USD' as const, amountPerMonth: 1000, firstMonth: 1, lastMonth: 3 }
    const r = convertStream({ ...base, forwardOverrides: { 2: 1.5 } })
    expect(r.rows.map((x) => x.forward.toNumber())).toEqual([1.35, 1.5, 1.35])
    expect(r.totalReceived.toNumber()).toBe(4200)
  })
})
