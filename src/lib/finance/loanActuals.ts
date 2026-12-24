import Decimal from 'decimal.js'
import { addMonths, endOfMonth, format, parseISO } from 'date-fns'
import { money, type MoneyInput } from '@/lib/money'

export interface LoanTxn {
  /** ISO date, YYYY-MM-DD. */
  date: string
  loanId: string
  description: string
  /** Signed: disbursements positive, repayments negative. */
  principal: MoneyInput
  interest: MoneyInput
  fees: MoneyInput
}

export interface LoanMonth {
  /** Month end, ISO. */
  monthEnd: string
  opening: Decimal
  principal: Decimal
  /** Net: interest charged less interest paid. */
  interest: Decimal
  /** Interest added to the loan in the month (lines that raise the balance). */
  interestCharged: Decimal
  /** Interest paid off in the month, as a positive amount. */
  interestPaid: Decimal
  fees: Decimal
  closing: Decimal
  /** Interest Accrual plus Reversal: Interest Accrual rows only. */
  accrual: Decimal
  /** accrual / opening x 12, only when both are positive. */
  impliedApr: Decimal | null
}

const iso = (d: Date) => format(d, 'yyyy-MM-dd')
const isAccrual = (description: string) => description === 'Interest Accrual' || description === 'Reversal: Interest Accrual'

/** Balance of a loan after all its transactions (Loan Actuals!E5:E6). */
export function loanBalance(txns: LoanTxn[], loanId: string, opening: MoneyInput = 0): Decimal {
  return txns
    .filter((t) => t.loanId === loanId)
    .reduce((a, t) => a.plus(t.principal).plus(t.interest).plus(t.fees), money(opening))
}

/** Month-by-month roll-forward for one loan, from the month it opened to the month of `asOf`. */
export function rollForwardLoan(txns: LoanTxn[], loanId: string, openDate: string, asOf: string, opening: MoneyInput = 0): LoanMonth[] {
  const mine = txns.filter((t) => t.loanId === loanId)
  const out: LoanMonth[] = []
  let prev = money(opening)
  let cursor = endOfMonth(parseISO(openDate))
  const end = endOfMonth(parseISO(asOf))
  while (cursor <= end) {
    const monthKey = format(cursor, 'yyyy-MM')
    const inMonth = mine.filter((t) => t.date.slice(0, 7) === monthKey)
    const sum = (f: (t: LoanTxn) => MoneyInput) => inMonth.reduce((a, t) => a.plus(f(t)), money(0))
    const principal = sum((t) => t.principal)
    const interest = sum((t) => t.interest)
    const fees = sum((t) => t.fees)
    const interestCharged = inMonth.reduce((a, t) => (money(t.interest).gt(0) ? a.plus(t.interest) : a), money(0))
    const interestPaid = inMonth.reduce((a, t) => (money(t.interest).lt(0) ? a.minus(t.interest) : a), money(0))
    const accrual = inMonth.filter((t) => isAccrual(t.description)).reduce((a, t) => a.plus(t.interest), money(0))
    const closing = prev.plus(principal).plus(interest).plus(fees)
    out.push({
      monthEnd: iso(cursor),
      opening: prev,
      principal,
      interest,
      interestCharged,
      interestPaid,
      fees,
      closing,
      accrual,
      impliedApr: prev.gt(0) && accrual.gt(0) ? accrual.div(prev).times(12) : null,
    })
    prev = closing
    cursor = endOfMonth(addMonths(cursor, 1))
  }
  return out
}

/**
 * Average implied APR over the 12 months to `asOf` (Loan Actuals!H4): the mean of positive monthly
 * APRs whose month end is on or after EDATE(asOf, -12), as the workbook does.
 */
export function averageImpliedApr(months: LoanMonth[], asOf: string): Decimal | null {
  const from = iso(addMonths(parseISO(asOf), -12))
  const aprs = months.filter((m) => m.monthEnd >= from && m.impliedApr?.gt(0)).map((m) => m.impliedApr!)
  return aprs.length === 0 ? null : aprs.reduce((a, r) => a.plus(r), money(0)).div(aprs.length)
}

/**
 * Loan rate as the balance-weighted average of each loan's 12-month implied APR (D6).
 * A loan with no usable APR is left out of the average.
 */
export function blendedLoanRate(loans: { apr: MoneyInput | null; balance: MoneyInput }[]): Decimal | null {
  const usable = loans.filter((l): l is { apr: MoneyInput; balance: MoneyInput } => l.apr !== null && money(l.balance).gt(0))
  const weight = usable.reduce((a, l) => a.plus(l.balance), money(0))
  if (weight.isZero()) return null
  return usable.reduce((a, l) => a.plus(money(l.apr).times(l.balance)), money(0)).div(weight)
}
