import { describe, expect, it } from 'vitest'
import { money } from '@/lib/money'
import { exposures, totalBy } from './exposure'
import type { ValuedAccount } from './valuation'

const row = (id: string, type: string, gbp: number | null, extra: Record<string, unknown> = {}) =>
  ({ account: { id, name: id, owner: 'Hope', type, currency: 'GBP', is_active: true, ...extra }, gbp: gbp === null ? null : money(gbp), asOf: null }) as unknown as ValuedAccount

describe('investment exposure', () => {
  const valued = [
    row('isa', 'stocks_shares', 100, { source: 'trading212' }),
    row('cfd', 'stocks_shares', 40, { source: 'manual', currency: 'USD' }),
    row('pot', 'pension', 300),
    row('land', 'other_property', 60),
    row('bank', 'cash', 10),
    row('home', 'property', 500),
    row('gone', 'stocks_shares', 999, { is_active: false }),
    row('unpriced', 'stocks_shares', null),
  ]
  it('always counts shares, adds the rest on request, and never the home', () => {
    expect(exposures(valued, { pensions: false, property: false, cash: false }).map((e) => [e.id, e.assetClass])).toEqual([
      ['isa', 'Trading 212'],
      ['cfd', 'Other shares'],
    ])
    expect(exposures(valued, { pensions: true, property: true, cash: true }).map((e) => e.id)).toEqual(['isa', 'cfd', 'pot', 'land', 'bank'])
  })
  it('totals by an attribute, largest first', () => {
    const all = exposures(valued, { pensions: true, property: true, cash: true })
    expect(totalBy(all, 'currency')).toEqual([
      { name: 'GBP', value: 470 },
      { name: 'USD', value: 40 },
    ])
  })
})
