// Recognises the same card transaction arriving twice by different routes (a CSV upload and the Lunch Flow sync, or a
// re-added Lunch Flow connection that issues new ids). Used by the sync and by the statement upload.
// No Deno, Node or app imports.

export interface MatchRow {
  date: string
  amount: number
  description?: string | null
  merchant_name?: string | null
}

/** Dates can differ between a bank's file and its feed by a few days. */
export const MATCH_DAYS = 3

const words = (r: MatchRow) => new Set(`${r.merchant_name ?? ''} ${r.description ?? ''}`.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3))
const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000

/**
 * The positions in `incoming` that are already covered by a row in `stored`. Each stored row covers one incoming row,
 * so two identical coffees stay two. The amount must be equal; on the same date that is enough, otherwise the dates
 * must be close and the wording must share a word.
 */
export function alreadyStored(incoming: MatchRow[], stored: MatchRow[]): Set<number> {
  const covered = new Set<number>()
  const used = new Set<number>()
  const storedWords = stored.map(words)
  const incomingWords = incoming.map(words)
  const share = (i: number, s: number) => [...incomingWords[i]!].some((w) => storedWords[s]!.has(w))
  const passes: ((i: number, s: number, gap: number) => boolean)[] = [
    (i, s, gap) => gap === 0 && share(i, s),
    (_i, _s, gap) => gap === 0,
    (i, s, gap) => gap <= 1 && share(i, s),
    (i, s, gap) => gap <= MATCH_DAYS && share(i, s),
  ]
  for (const fits of passes) {
    incoming.forEach((row, i) => {
      if (covered.has(i)) return
      const s = stored.findIndex((o, j) => !used.has(j) && Math.round(o.amount * 10_000) === Math.round(row.amount * 10_000) && fits(i, j, days(row.date, o.date)))
      if (s < 0) return
      covered.add(i)
      used.add(s)
    })
  }
  return covered
}

/** Money arriving on a card to pay it off. The same money leaves a bank account, so it is a transfer, not income. */
export function isCardPayment(row: MatchRow): boolean {
  return row.amount > 0 && /payment received\s*-?\s*thank you/i.test(`${row.merchant_name ?? ''} ${row.description ?? ''}`)
}
