import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'
import { rateFor, toGbp, type RateTable } from './fx'

export type Owner = 'Hope' | 'Vanessa' | 'Joint'
export type AccountType = 'cash' | 'stocks_shares' | 'pension' | 'property' | 'other_property' | 'liability'

export interface AccountBalance {
  name: string
  owner: Owner
  type: AccountType
  currency: string
  /** Balance in the account's own currency; liabilities are entered positive. */
  native: MoneyInput
}

export interface NetWorthSummary {
  byType: Record<AccountType, Decimal>
  assets: Decimal
  liabilities: Decimal
  netWorth: Decimal
  /** Stocks and shares plus cash. */
  investable: Decimal
  /** Pensions, primary home and other property. */
  illiquid: Decimal
  byOwner: Record<Owner, { assets: Decimal; liabilities: Decimal; netWorth: Decimal }>
}

const TYPES: AccountType[] = ['cash', 'stocks_shares', 'pension', 'property', 'other_property', 'liability']
const OWNERS: Owner[] = ['Hope', 'Vanessa', 'Joint']

/** The workbook's "Both" owner (CFD account) is a Joint account; see workbook-logic.md D9. */
export const normaliseOwner = (o: string): Owner => (o === 'Both' ? 'Joint' : (o as Owner))

export function summariseNetWorth(accounts: AccountBalance[], rates: RateTable): NetWorthSummary {
  const byType = Object.fromEntries(TYPES.map((t) => [t, money(0)])) as Record<AccountType, Decimal>
  const byOwner = Object.fromEntries(
    OWNERS.map((o) => [o, { assets: money(0), liabilities: money(0), netWorth: money(0) }]),
  ) as NetWorthSummary['byOwner']

  for (const a of accounts) {
    const gbp = toGbp(a.native, rateFor(rates, a.currency))
    byType[a.type] = byType[a.type].plus(gbp)
    const o = byOwner[a.owner]
    if (a.type === 'liability') o.liabilities = o.liabilities.plus(gbp)
    else o.assets = o.assets.plus(gbp)
  }
  for (const o of OWNERS) byOwner[o].netWorth = byOwner[o].assets.minus(byOwner[o].liabilities)

  const assets = byType.cash.plus(byType.stocks_shares).plus(byType.pension).plus(byType.property).plus(byType.other_property)
  const liabilities = byType.liability
  return {
    byType,
    assets,
    liabilities,
    netWorth: assets.minus(liabilities),
    investable: byType.stocks_shares.plus(byType.cash),
    illiquid: byType.pension.plus(byType.property).plus(byType.other_property),
    byOwner,
  }
}
