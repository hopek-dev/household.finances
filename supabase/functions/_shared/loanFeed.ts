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
  /** The rest are used to check how earlier payments were split; leave them out when only the interest is known. */
  description?: string
  principal?: number
  fees?: number
}

export interface SplitEvidence {
  /** Earlier payments that could be checked. */
  checked: number
  /** How many of them paid accrued interest first. */
  interestFirst: number
  /** At least three payments checked and nearly all of them interest first. */
  confirmed: boolean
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

/** The one stand-in line each loan carries for interest that has accrued since the servicer's last posting. */
export const ACCRUED_DESCRIPTION = 'Interest accrued, not yet posted'

/**
 * What the servicer's balance exceeds the posted ledger by, when it does: interest accrued since the last posted line.
 * `owed` is what the feed says is owed (positive). Returns null when the ledger already matches or exceeds the balance,
 * which is left for the difference check to show rather than hidden.
 */
export function accruedGap(lines: LedgerLine[], opening: number, owed: number): number | null {
  const posted = lines.filter((l) => l.description !== ACCRUED_DESCRIPTION)
  const balance = posted.reduce((s, l) => s + (l.principal ?? 0) + l.interest + (l.fees ?? 0), opening)
  const gap = cents(owed - balance)
  return gap > 0 ? gap : null
}
const isPayment = (l: LedgerLine) => /payment/i.test(l.description ?? '') && (l.principal ?? 0) + l.interest + (l.fees ?? 0) < 0

/**
 * How the servicer split earlier payments, from the ledger. A payment is "interest first" when the interest it paid is
 * the smaller of the payment and the interest accrued and unpaid before it (accruals count before a payment on the same
 * day). Nothing is assumed when there are too few payments to judge.
 */
export function splitEvidence(ledger: LedgerLine[]): SplitEvidence {
  const ordered = [...ledger].sort((a, b) => a.date.localeCompare(b.date) || Number(isPayment(a)) - Number(isPayment(b)))
  let unpaid = 0
  let checked = 0
  let interestFirst = 0
  for (const l of ordered) {
    if (isPayment(l)) {
      const paid = -((l.principal ?? 0) + l.interest + (l.fees ?? 0))
      const paidInterest = -l.interest
      checked++
      if (Math.abs(paidInterest - Math.min(paid, Math.max(0, unpaid))) <= 0.02) interestFirst++
    }
    unpaid = cents(unpaid + l.interest)
  }
  return { checked, interestFirst, confirmed: checked >= 3 && interestFirst / checked >= 0.9 }
}
/** Minus, without a negative zero. */
const minus = (v: number) => (v === 0 ? 0 : -v)

/**
 * The ledger lines to add for a loan: lines dated after the ledger's latest, so nothing already uploaded is repeated,
 * in date order. `idPrefix` keeps ids from two loans apart.
 */
export function ledgerLinesFromFeed(feed: FeedLine[], allLines: LedgerLine[], idPrefix: string): NewLedgerLine[] {
  // The accrued line is a stand-in for interest the servicer has not posted: it is not a posting, so it sets no "latest" date.
  const ledger = allLines.filter((l) => l.description !== ACCRUED_DESCRIPTION)
  // Marked as estimated unless the ledger's own history shows the servicer pays interest first.
  const confirmed = splitEvidence(ledger).confirmed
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
      line = { date: t.date, description: confirmed ? 'Loan Payment' : 'Loan Payment (split estimated)', principal: minus(cents(paid - toInterest)), interest: minus(toInterest), fees: 0, estimated: !confirmed }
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
