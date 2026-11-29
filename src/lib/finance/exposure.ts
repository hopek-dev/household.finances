import type { ValuedAccount } from './valuation'

/** What the household is exposed to: every asset that can be counted as an investment, one row per account. */
export type AssetClass = 'Trading 212' | 'Other shares' | 'Pensions' | 'Other property' | 'Cash'

export interface Exposure {
  id: string
  name: string
  assetClass: AssetClass
  owner: string
  currency: string
  gbp: number
  asOf: string | null
}

export interface ExposureOptions {
  pensions: boolean
  property: boolean
  cash: boolean
}

/** Active, valued accounts. Shares always count; pensions, other property and cash only when asked. The home never does. */
export function exposures(valued: ValuedAccount[], include: ExposureOptions): Exposure[] {
  const classOf = (v: ValuedAccount): AssetClass | null => {
    switch (v.account.type) {
      case 'stocks_shares':
        return v.account.source === 'trading212' ? 'Trading 212' : 'Other shares'
      case 'pension':
        return include.pensions ? 'Pensions' : null
      case 'other_property':
        return include.property ? 'Other property' : null
      case 'cash':
        return include.cash ? 'Cash' : null
      default:
        return null
    }
  }
  return valued.flatMap((v) => {
    const assetClass = classOf(v)
    if (!assetClass || !v.account.is_active || v.gbp === null) return []
    return [
      {
        id: v.account.id,
        name: v.account.name,
        assetClass,
        owner: v.account.owner,
        currency: v.account.currency.trim(),
        gbp: v.gbp.toDecimalPlaces(2).toNumber(),
        asOf: v.asOf,
      },
    ]
  })
}

/** Totals by one attribute, largest first. */
export function totalBy(rows: Exposure[], key: 'assetClass' | 'owner' | 'currency' | 'name'): { name: string; value: number }[] {
  const totals = new Map<string, number>()
  for (const r of rows) totals.set(r[key], (totals.get(r[key]) ?? 0) + r.gbp)
  return [...totals].map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 })).sort((a, b) => b.value - a.value)
}
