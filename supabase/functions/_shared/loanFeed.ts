// Turns a loan servicer's lines, as Lunch Flow reports them, into loan ledger lines. No Deno, Node or app imports.
//
// Observed on the University Accounting Service feed (read on 2026-12-24): an "Interest Accrual" line is a negative
// amount (the balance grew) and a "Loan Payment" line a positive one. A payment arrives as one amount, with no split
// between interest and principal, so the split is estimated: accrued interest is paid first, then principal. The
// ledger's balance is the sum of its lines, so the split changes only the interest and principal columns, not the balance.

export interface FeedLine {
  id: string
  date: string
  amount: number
  description: string | null
  merchant: string | null
}

export interface LedgerLine {
  date: string
  interest: number
}

export interface NewLedgerLine {
  external_id: string
  date: string
  description: string
  principal: number
  interest: number
  fees: number
  occurrence: number
  estimated: boolean
}

const cents = (v: number) => Math.round(v * 100) / 100
/** Minus, without a negative zero. */
const minus = (v: number) => (v === 0 ? 0 : -v)

/**
 * The ledger lines to add for a loan: lines dated after the ledger's latest, so nothing already uploaded is repeated,
 * in date order. `idPrefix` keeps ids from two loans apart.
 */
export function ledgerLinesFromFeed(feed: FeedLine[], ledger: LedgerLine[], idPrefix: string): NewLedgerLine[] {
  const latest = ledger.reduce((m, l) => (l.date > m ? l.date : m), '')
  // Interest accrued and not yet paid, as the ledger stands.
  let unpaid = Math.max(0, cents(ledger.reduce((s, l) => s + l.interest, 0)))
  const seen = new Map<string, number>()
  const out: NewLedgerLine[] = []
  for (const t of [...feed].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    if (t.date <= latest || t.amount === 0) continue
    const text = `${t.description ?? ''} ${t.merchant ?? ''}`
    let line: Omit<NewLedgerLine, 'external_id' | 'occurrence'>
    if (/interest/i.test(text) && t.amount < 0) {
      const interest = cents(-t.amount)
      unpaid = cents(unpaid + interest)
      line = { date: t.date, description: 'Interest Accrual', principal: 0, interest, fees: 0, estimated: false }
    } else if (t.amount > 0) {
      const paid = cents(t.amount)
      const toInterest = Math.min(paid, unpaid)
      unpaid = cents(unpaid - toInterest)
      line = { date: t.date, description: 'Loan Payment (split estimated)', principal: minus(cents(paid - toInterest)), interest: minus(toInterest), fees: 0, estimated: true }
    } else {
      line = { date: t.date, description: 'Charge', principal: 0, interest: 0, fees: minus(cents(t.amount)), estimated: false }
    }
    // Two identical lines on one day are separate lines: the ledger numbers them.
    const key = `${line.date}|${line.description}|${line.principal}|${line.interest}|${line.fees}`
    const occurrence = (seen.get(key) ?? 0) + 1
    seen.set(key, occurrence)
    out.push({ ...line, external_id: `${idPrefix}:${t.id}`, occurrence })
  }
  return out
}
