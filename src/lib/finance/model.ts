import Decimal from 'decimal.js'
import { addMonths, format, parseISO, startOfMonth } from 'date-fns'
import { money, type MoneyInput } from '@/lib/money'
import type { TaxYearParams } from './tax'

export interface AssumptionRow {
  key: string
  value_type: string
  value_numeric: MoneyInput | null
  value_text: string | null
  effective_from: string
}

/** The assumption values in force on `today`: for each key, the row with the latest effective_from not after today. */
export function currentAssumptions(rows: AssumptionRow[], today: string): Map<string, Decimal | string> {
  const best = new Map<string, AssumptionRow>()
  for (const r of rows) {
    if (r.effective_from > today) continue
    const cur = best.get(r.key)
    if (!cur || r.effective_from > cur.effective_from) best.set(r.key, r)
  }
  return new Map([...best].map(([k, r]) => [k, r.value_type === 'text' ? (r.value_text ?? '') : money(r.value_numeric ?? 0)]))
}

/** A numeric assumption; throws a readable error when it is missing instead of silently using zero. */
export function numAssumption(m: Map<string, Decimal | string>, key: string): Decimal {
  const v = m.get(key)
  if (v === undefined || typeof v === 'string') throw new Error(`Assumption "${key}" is not set (Settings)`)
  return v
}

/** The UK tax year (starts 6 April) a date falls in, by its starting calendar year. */
export function taxYearOf(date: string): number {
  const y = Number(date.slice(0, 4))
  const afterStart = date.slice(5) >= '04-06'
  return afterStart ? y : y - 1
}

export interface TaxYearRow {
  start_year: number
  personal_allowance: MoneyInput
  pa_taper_threshold: MoneyInput
  basic_limit: MoneyInput
  higher_limit: MoneyInput
  basic_rate: MoneyInput
  higher_rate: MoneyInput
  additional_rate: MoneyInput
  ni_primary_threshold: MoneyInput
  ni_upper_earnings: MoneyInput
  ni_main_rate: MoneyInput
  ni_upper_rate: MoneyInput
}

export const taxParams = (r: TaxYearRow): TaxYearParams => ({
  personalAllowance: r.personal_allowance,
  paTaperThreshold: r.pa_taper_threshold,
  basicLimit: r.basic_limit,
  higherLimit: r.higher_limit,
  basicRate: r.basic_rate,
  higherRate: r.higher_rate,
  additionalRate: r.additional_rate,
  niPrimaryThreshold: r.ni_primary_threshold,
  niUpperEarnings: r.ni_upper_earnings,
  niMainRate: r.ni_main_rate,
  niUpperRate: r.ni_upper_rate,
})

/** The tax year row for a date: that year if present, otherwise the most recent earlier one. */
export function pickTaxYear<T extends { start_year: number }>(rows: T[], date: string): T | undefined {
  const want = taxYearOf(date)
  return [...rows].filter((r) => r.start_year <= want).sort((a, b) => b.start_year - a.start_year)[0]
}

/** Totals from the budget plan lines used by the wealth model (annual net savings, monthly expenses). */
export function planTotals(lines: { kind: 'income' | 'expense'; plan_annual: MoneyInput }[]) {
  const sum = (k: 'income' | 'expense') => lines.filter((l) => l.kind === k).reduce((a, l) => a.plus(l.plan_annual), money(0))
  const incomeAnnual = sum('income')
  const expenseAnnual = sum('expense')
  return { incomeAnnual, expenseAnnual, annualNetSavings: incomeAnnual.minus(expenseAnnual), monthlyExpenses: expenseAnnual.div(12) }
}

/** First day of the month after `today`, as YYYY-MM: month 1 of every loan schedule. */
export function scheduleStartMonth(today: string): string {
  return format(startOfMonth(addMonths(parseISO(today), 1)), 'yyyy-MM')
}

/** The calendar month (YYYY-MM) of schedule month `n` (1 = start). */
export function scheduleMonthLabel(start: string, n: number): string {
  return format(addMonths(parseISO(`${start}-01`), n - 1), 'yyyy-MM')
}

/** Employer contribution per month: a percentage of base salary when one is set (D8), otherwise the typed amount. */
export function potEmployerMonthly(pot: { employer_pct_of_base: MoneyInput | null; employer_monthly: MoneyInput }, baseSalary: MoneyInput): Decimal {
  return pot.employer_pct_of_base !== null ? money(pot.employer_pct_of_base).times(baseSalary).div(12) : money(pot.employer_monthly)
}

/**
 * Schedule month number (1 = the start month) for a YYYY-MM month. A month before the start counts as month 1
 * (already due); anything that is not a month gives null.
 */
export function scheduleMonthIndex(start: string, ym: string): number | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) return null
  const n = (Number(ym.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + (Number(ym.slice(5, 7)) - Number(start.slice(5, 7))) + 1
  return Math.max(1, n)
}
