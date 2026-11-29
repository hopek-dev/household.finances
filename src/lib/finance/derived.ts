import { money } from '@/lib/money'
import type { SnapshotRow } from './valuation'

/**
 * Figures entered in one place and used everywhere else. Each has exactly one source:
 * a loan account's balance is its loan ledger, and a planned asset sale is worth what its account is worth.
 */

/** Replaces the typed balances of accounts that hold loans with the balance of those loans' ledgers. */
export function withLedgerBalances(
  snapshots: SnapshotRow[],
  loans: { id: string; account_id: string | null; opening_balance: number; open_date: string }[],
  txns: { loan_id: string; date: string; principal: number; interest: number; fees: number }[],
): { snapshots: SnapshotRow[]; fromLedger: Set<string> } {
  const byAccount = new Map<string, { balance: ReturnType<typeof money>; asOf: string }>()
  for (const l of loans) {
    if (!l.account_id) continue
    const mine = txns.filter((t) => t.loan_id === l.id)
    if (mine.length === 0 && Number(l.opening_balance) === 0) continue // nothing in the ledger yet: keep what was typed
    const prev = byAccount.get(l.account_id) ?? { balance: money(0), asOf: '' }
    byAccount.set(l.account_id, {
      balance: mine.reduce((s, t) => s.plus(t.principal).plus(t.interest).plus(t.fees), prev.balance.plus(l.opening_balance)),
      asOf: mine.reduce((m, t) => (t.date > m ? t.date : m), prev.asOf > l.open_date ? prev.asOf : l.open_date),
    })
  }
  const derived = [...byAccount].map(([account_id, v]) => ({ account_id, as_of_date: v.asOf, native_value: v.balance.toDecimalPlaces(4).toNumber() }))
  return { snapshots: [...snapshots.filter((s) => !byAccount.has(s.account_id)), ...derived], fromLedger: new Set(byAccount.keys()) }
}

/**
 * A stored amount above zero only marks a sale as planned; what it is worth is the linked account's current value in
 * pounds. A sale with no linked account keeps its typed amount.
 */
export function valuePlannedSales<S extends { account_id: string | null; proceeds: number }>(
  sales: S[],
  accountGbp: Map<string, number>,
): (S & { planned: boolean })[] {
  return sales.map((s) => {
    const planned = s.proceeds > 0
    const proceeds = !planned ? 0 : s.account_id ? (accountGbp.get(s.account_id) ?? 0) : s.proceeds
    return { ...s, planned, proceeds }
  })
}

/** Account sources whose balances come only from their connector. */
export const API_SOURCES: Record<string, { name: string; page: string }> = {
  trading212: { name: 'Trading 212', page: '/investments' },
  monzo: { name: 'Monzo', page: '/transactions' },
  lunchflow: { name: 'Lunch Flow', page: '/transactions?tab=cards' },
}

/** A Trading 212, Monzo or Lunch Flow account is worth only what its connector reported: typed or imported balances are ignored. */
export function apiOnlyBalances<S extends SnapshotRow & { source?: string | null }>(snapshots: S[], accounts: { id: string; source: string }[]): S[] {
  const synced = new Map(accounts.filter((a) => a.source in API_SOURCES).map((a) => [a.id, a.source]))
  return snapshots.filter((s) => !synced.has(s.account_id) || s.source === synced.get(s.account_id))
}
