import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

/** Bank and card transactions before this date are ignored everywhere (the loan ledger keeps its full history). */
export const HISTORY_START = '2026-01-01'

/** The 12 months of a budget year, January to December, as YYYY-MM. */
export function budgetMonths(budgetYear: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `${budgetYear}-${String(i + 1).padStart(2, '0')}`)
}

/** The budget year (the calendar year) that contains a YYYY-MM-DD date. */
export const budgetYearOf = (date: string): number => Number(date.slice(0, 4))

/** Months that have finished before `today`'s month, within the budget year (D2: YTD runs to the last completed month). */
export function completedMonths(budgetYear: number, today: string): string[] {
  const current = today.slice(0, 7)
  return budgetMonths(budgetYear).filter((m) => m < current)
}

export interface ActualTxn {
  /** YYYY-MM-DD */
  date: string
  amount: MoneyInput
  category_id: string | null
  is_transfer: boolean
}

export interface ActualCategory {
  id: string
  kind: 'income' | 'expense'
}

export interface ActualOverride {
  /** First day of the month, YYYY-MM-01 */
  month: string
  category_id: string
  amount: MoneyInput
}

/**
 * Actual per category per month (D2): the sum of real transactions, or a manual override for that
 * month and category when one exists. Expenses are positive spend (money out), income positive money in.
 * Transfers and uncategorised transactions never count.
 */
export function monthlyActuals(
  txns: ActualTxn[],
  categories: ActualCategory[],
  overrides: ActualOverride[] = [],
): Map<string, Map<string, Decimal>> {
  const kind = new Map(categories.map((c) => [c.id, c.kind]))
  const out = new Map<string, Map<string, Decimal>>()
  const bump = (cat: string, month: string, v: Decimal) => {
    const m = out.get(cat) ?? new Map<string, Decimal>()
    m.set(month, (m.get(month) ?? money(0)).plus(v))
    out.set(cat, m)
  }
  for (const t of txns) {
    if (t.is_transfer || !t.category_id) continue
    const k = kind.get(t.category_id)
    if (!k) continue
    bump(t.category_id, t.date.slice(0, 7), k === 'expense' ? money(t.amount).negated() : money(t.amount))
  }
  for (const o of overrides) {
    const m = out.get(o.category_id) ?? new Map<string, Decimal>()
    m.set(o.month.slice(0, 7), money(o.amount))
    out.set(o.category_id, m)
  }
  return out
}

/** Monthly plan = annual plan / 12 (Budget!E = B/12). */
export const monthlyPlan = (planAnnual: MoneyInput): Decimal => money(planAnnual).div(12)

export interface BudgetLine {
  category_id: string
  plan_annual: MoneyInput
}

export interface BudgetRow {
  category_id: string
  planMonthly: Decimal
  ytdPlan: Decimal
  ytdActual: Decimal
  /** actual - plan: for expenses positive means overspent. */
  ytdVariance: Decimal
  months: Map<string, Decimal>
}

/** Plan vs actual for each budget line over the completed months of the year. */
export function budgetRows(lines: BudgetLine[], actuals: Map<string, Map<string, Decimal>>, months: string[]): BudgetRow[] {
  return lines.map((l) => {
    const perMonth = actuals.get(l.category_id) ?? new Map<string, Decimal>()
    const planMonthly = monthlyPlan(l.plan_annual)
    const ytdActual = months.reduce((a, m) => a.plus(perMonth.get(m) ?? 0), money(0))
    const ytdPlan = planMonthly.times(months.length)
    return { category_id: l.category_id, planMonthly, ytdPlan, ytdActual, ytdVariance: ytdActual.minus(ytdPlan), months: perMonth }
  })
}

/** Money saved (in cash), invested or put into a capital purchase: it leaves the bank but is not spending. */
export const isSetAside = (c: { group?: string | null }): boolean => c.group === 'savings' || c.group === 'investments' || c.group === 'capital'
export const isSpending = (c: { kind: string; group?: string | null }): boolean => c.kind === 'expense' && !isSetAside(c)

/**
 * The student loan ledger's payments as budget transactions: money out is negative, in pounds. Only payment lines count
 * (disbursements, interest, fees and capitalisation are not money from the bank); a reversed payment nets off.
 */
export function loanPaymentTxns(
  ledger: { date: string; description: string; principal: number; interest: number; fees: number }[],
  category_id: string,
  /** Pounds per dollar on a date. */
  rateOn: (date: string) => MoneyInput,
): ActualTxn[] {
  return ledger
    .filter((t) => /payment/i.test(t.description))
    .map((t) => ({ date: t.date, amount: money(t.principal).plus(t.interest).plus(t.fees).times(rateOn(t.date)).toNumber(), category_id, is_transfer: false }))
}
