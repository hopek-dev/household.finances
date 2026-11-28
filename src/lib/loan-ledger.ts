// Pure ledger helpers shared by the app and by scripts/import_loan_history.ts. No imports, and only
// syntax Node can run directly, so the script can import this file as it is.

export interface LedgerKeyFields {
  loan_id: string
  date: string
  description: string
  principal: number
  interest: number
  fees: number
}

/** Identity of a ledger line, ignoring which copy of an identical line it is. */
export const ledgerKey = (r: LedgerKeyFields): string =>
  [r.loan_id, r.date, r.description, r.principal.toFixed(4), r.interest.toFixed(4), r.fees.toFixed(4)].join('|')

/**
 * Numbers identical lines 1, 2, ... in the order given, so two genuine identical charges on one day are both
 * kept and an overlapping or longer file numbers the shared lines the same way.
 */
export function numberOccurrences<T extends LedgerKeyFields>(rows: T[]): (T & { occurrence: number })[] {
  const seen = new Map<string, number>()
  return rows.map((r) => {
    const key = ledgerKey(r)
    const n = (seen.get(key) ?? 0) + 1
    seen.set(key, n)
    return { ...r, occurrence: n }
  })
}

/** Ledger balance of one loan on `date` (inclusive): opening balance plus every line up to then. Cent-exact. */
export function balanceAsOf(
  opening: number,
  rows: { date: string; principal: number; interest: number; fees: number }[],
  date: string,
): number {
  const cents = (v: number) => Math.round(v * 10000)
  let total = cents(opening)
  for (const r of rows) if (r.date <= date) total += cents(r.principal) + cents(r.interest) + cents(r.fees)
  return total / 10000
}
