import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

/** A feed whose newest line is older than this, in days, may not be keeping up. Interest accrues at least monthly. */
const STALE_DAYS = 40

export interface LoanFeedComparison {
  ledger: Decimal
  /** Date of the newest ledger line, or '' when there are none. */
  ledgerTo: string
  /** What the feed says is owed, or null when no balance has been read. */
  feed: Decimal | null
  /** Feed less ledger: positive when the servicer says more is owed than the ledger shows. */
  difference: Decimal | null
  /** The feed's newest line, when it is old enough to doubt the feed. */
  staleSince: string | null
}

/** Sets the loan ledger beside the balance a feed reports. The feed's balance is negative while money is owed. */
export function compareLoanFeed(
  loan: { id: string; opening_balance: MoneyInput },
  ledger: { loan_id: string; date: string; principal: MoneyInput; interest: MoneyInput; fees: MoneyInput }[],
  feed: { balance: number | null; feed_latest: string | null } | undefined,
  today: string,
): LoanFeedComparison {
  const mine = ledger.filter((t) => t.loan_id === loan.id)
  const balance = mine.reduce((a, t) => a.plus(t.principal).plus(t.interest).plus(t.fees), money(loan.opening_balance))
  const owed = feed && feed.balance !== null ? money(feed.balance).negated() : null
  const latest = feed?.feed_latest ?? null
  return {
    ledger: balance,
    ledgerTo: mine.reduce((m, t) => (t.date > m ? t.date : m), ''),
    feed: owed,
    difference: owed ? owed.minus(balance) : null,
    staleSince: latest && (Date.parse(today) - Date.parse(latest)) / 86_400_000 > STALE_DAYS ? latest : null,
  }
}
