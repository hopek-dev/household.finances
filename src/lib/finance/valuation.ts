import Decimal from 'decimal.js'
import { differenceInCalendarDays, parseISO } from 'date-fns'
import { money, type MoneyInput } from '@/lib/money'
import type { AccountBalance, AccountType, Owner } from './networth'
import type { RateTable } from './fx'

export interface RateRow {
  currency: string
  rate_to_gbp: MoneyInput
  as_of: string
  is_override: boolean
}

export interface CurrentRate {
  rate: Decimal
  asOf: string
  isOverride: boolean
}

/**
 * The rate in force per currency. The latest manual override wins over every automatic rate;
 * without an override, the most recent rate wins. GBP is always 1.
 */
export function currentRates(rows: RateRow[]): Record<string, CurrentRate> {
  const out: Record<string, CurrentRate> = {}
  const by = new Map<string, RateRow[]>()
  for (const r of rows) by.set(r.currency, [...(by.get(r.currency) ?? []), r])
  for (const [currency, list] of by) {
    const newest = (xs: RateRow[]) => xs.reduce((a, b) => (b.as_of > a.as_of ? b : a))
    const overrides = list.filter((r) => r.is_override)
    const pick = overrides.length > 0 ? newest(overrides) : newest(list)
    out[currency] = { rate: money(pick.rate_to_gbp), asOf: pick.as_of, isOverride: pick.is_override }
  }
  out.GBP = { rate: money(1), asOf: out.GBP?.asOf ?? '', isOverride: false }
  return out
}

export const rateTable = (rates: Record<string, CurrentRate>): RateTable =>
  Object.fromEntries(Object.entries(rates).map(([c, r]) => [c, r.rate]))

export interface SnapshotRow {
  account_id: string
  as_of_date: string
  native_value: MoneyInput
}

/** Most recent snapshot per account. */
export function latestSnapshots<T extends SnapshotRow>(rows: T[]): Map<string, T> {
  const out = new Map<string, T>()
  for (const r of rows) {
    const cur = out.get(r.account_id)
    if (!cur || r.as_of_date > cur.as_of_date) out.set(r.account_id, r)
  }
  return out
}

/** True when `asOf` is missing or more than `thresholdDays` before `today` (both YYYY-MM-DD). */
export function isStale(asOf: string | null | undefined, today: string, thresholdDays: number): boolean {
  if (!asOf) return true
  return differenceInCalendarDays(parseISO(today), parseISO(asOf)) > thresholdDays
}

export interface AccountRow {
  id: string
  name: string
  owner: Owner
  type: AccountType
  currency: string
  is_active: boolean
  /** Where its balance comes from: 'trading212' accounts are valued only from the API. */
  source?: string
  provider?: string | null
}

export interface ValuedAccount {
  account: AccountRow
  native: Decimal | null
  asOf: string | null
  gbp: Decimal | null
  /** Signed contribution to net worth (liabilities negative). */
  signedGbp: Decimal | null
  rate: CurrentRate | undefined
}

/** Latest snapshot of each account revalued at the rate in force. Accounts without a snapshot have null values. */
export function valueAccounts(accounts: AccountRow[], snapshots: SnapshotRow[], rates: Record<string, CurrentRate>): ValuedAccount[] {
  const latest = latestSnapshots(snapshots)
  return accounts.map((account) => {
    const snap = latest.get(account.id)
    const rate = rates[account.currency]
    if (!snap || !rate) return { account, native: null, asOf: snap?.as_of_date ?? null, gbp: null, signedGbp: null, rate }
    const native = money(snap.native_value)
    const gbp = native.times(rate.rate)
    return { account, native, asOf: snap.as_of_date, gbp, signedGbp: account.type === 'liability' ? gbp.negated() : gbp, rate }
  })
}

/** Active accounts that have a snapshot, as input to `summariseNetWorth`. */
export function toBalances(valued: ValuedAccount[]): AccountBalance[] {
  return valued
    .filter((v) => v.account.is_active && v.native !== null)
    .map((v) => ({
      name: v.account.name,
      owner: v.account.owner,
      type: v.account.type,
      currency: v.account.currency,
      native: v.native as Decimal,
    }))
}
