import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'
import { potEmployerMonthly } from './model'
import { packageAt, type IncomeRow, type PayChange } from './pay'

/**
 * What goes into pensions over some months, yours and your employer's together. The employer's share of salary follows
 * the salary in force each month, so a pay change moves it from that month. Archived pots are left out by the caller.
 */
export function pensionContributions(
  pots: { owner: string; your_monthly: MoneyInput; employer_monthly: MoneyInput; employer_pct_of_base: MoneyInput | null }[],
  income: IncomeRow[],
  changes: PayChange[],
  months: string[],
): Decimal {
  return months.reduce(
    (total, month) =>
      pots.reduce((sum, pot) => sum.plus(pot.your_monthly).plus(potEmployerMonthly(pot, packageAt(income, changes, pot.owner, month).salary)), total),
    money(0),
  )
}

/** A share of something, zero when there is nothing to take a share of. */
export const shareOf = (part: MoneyInput, whole: MoneyInput): Decimal => (money(whole).isZero() ? money(0) : money(part).div(whole))
