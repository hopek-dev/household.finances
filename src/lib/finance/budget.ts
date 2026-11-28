import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

export interface SavingsPlanMonth {
  netSavings: Decimal
  plannedInvestment: Decimal
  leftover: Decimal
  /** Cumulative leftover cash including monthly interest (Budget row 66). */
  cumulativeCash: Decimal
}

/**
 * Savings plan across the budget year (Budget rows 62-66): leftover = net savings - planned
 * investment, and cash compounds at cashRate/12 a month. Interest applies from the second month.
 */
export function savingsPlan(netSavings: MoneyInput[], plannedInvestments: MoneyInput[], cashRate: MoneyInput): SavingsPlanMonth[] {
  const monthly = money(cashRate).div(12)
  let cash = money(0)
  return netSavings.map((s, i) => {
    const net = money(s)
    const planned = money(plannedInvestments[i] ?? 0)
    const leftover = net.minus(planned)
    cash = i === 0 ? leftover : cash.times(monthly.plus(1)).plus(leftover)
    return { netSavings: net, plannedInvestment: planned, leftover, cumulativeCash: cash }
  })
}

/** Net savings = income - expenses. */
export const netSavings = (income: MoneyInput, expenses: MoneyInput): Decimal => money(income).minus(expenses)

/** Savings rate = net savings / income; zero when there is no income. */
export function savingsRate(income: MoneyInput, expenses: MoneyInput): Decimal {
  const inc = money(income)
  return inc.isZero() ? money(0) : netSavings(inc, expenses).div(inc)
}
