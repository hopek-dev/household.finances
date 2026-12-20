import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'
import { parsePayChanges, payByMonth } from './pay'
import { budgetMonths } from './budgetActuals'
import { parseLumpOverrides } from './loanPlan'
import type { taxParams } from './model'

/**
 * Budget lines that are worked out from where the figure is entered, so nothing is typed twice: pay from the Income &
 * Tax page, student loan repayments from the loan settings and schedule. (The mortgage is the other way round: the
 * budget is its source and the wealth model reads it.)
 */
export interface BudgetLinkInput {
  year: number
  categories: { id: string; name: string }[]
  income: { person: string; type: string; gross_annual: number; salary_sacrifice_monthly: number; bonus_sacrifice_annual: number; pay_month: number | null }[]
  taxYears: Parameters<typeof taxParams>[0][]
  assumptions: Map<string, Decimal | string>
}

export type MonthlyAmounts = Map<string, Decimal>

/** Categories the app finds by name: renaming or moving one would break the link. */
export const isLinkedCategory = (name: string) => /^(Salary|Bonus) - (Hope|Vanessa)$/.test(name) || name === 'Student Loan Repayment' || name === 'Mortgage'

/** Month by month amounts for each linked category of one budget year. Categories not linked are absent. */
export function linkedBudget(i: BudgetLinkInput): Map<string, MonthlyAmounts> {
  const months = budgetMonths(i.year)
  const out = new Map<string, MonthlyAmounts>()
  const byName = (name: string) => i.categories.find((c) => c.name === name)?.id
  const set = (name: string, amount: (month: string) => MoneyInput) => {
    const id = byName(name)
    if (id) out.set(id, new Map(months.map((m) => [m, money(amount(m))])))
  }

  // Pay is worked out by UK tax year, so a calendar year draws on two of them; dated pay changes apply from their month.
  const taxYears = i.taxYears as (Parameters<typeof taxParams>[0] & { start_year: number })[]
  const changes = parsePayChanges(i.assumptions.get('pay_changes'))
  for (const person of ['Hope', 'Vanessa']) {
    if (!i.income.some((r) => r.person === person && (r.type === 'salary' || r.type === 'bonus')) && !changes.some((c) => c.person === person)) continue
    const pay = payByMonth(months, i.income, changes, person, taxYears)
    if (pay.size === 0) continue
    set(`Salary - ${person}`, (m) => pay.get(m)?.netSalary ?? 0)
    set(`Bonus - ${person}`, (m) => pay.get(m)?.netBonus ?? 0)
  }

  const number = (key: string) => {
    const v = i.assumptions.get(key)
    return v instanceof Decimal ? v : null
  }
  const monthly = number('hope_loan_monthly_payment')
  if (monthly) {
    const lump = number('hope_loan_annual_lump') ?? money(0)
    const lumps = parseLumpOverrides(i.assumptions.get('hope_lump_overrides'))
    const vStart = i.assumptions.get('vanessa_loan_start')
    const vMonthly = number('vanessa_loan_monthly_payment') ?? money(0)
    set('Student Loan Repayment', (m) => {
      const lumpNow = lumps[m] !== undefined ? money(lumps[m]) : m.endsWith('-05') ? lump : money(0)
      const vanessa = typeof vStart === 'string' && vStart !== '' && m >= vStart ? vMonthly : money(0)
      return monthly.plus(lumpNow).plus(vanessa)
    })
  }
  return out
}

export interface EffectiveLine {
  category_id: string
  plan_annual: number
  /** Worked out from another page (black), unless typed over (blue). */
  linked: boolean
  /** Month by month amounts, when the line is linked and not typed over. */
  monthly?: MonthlyAmounts
}

/** The `budget_overrides` assumption: JSON list of "year|categoryId" for linked lines typed over by hand. */
export function parseBudgetOverrides(text: unknown): Set<string> {
  try {
    const v: unknown = JSON.parse(typeof text === 'string' && text !== '' ? text : '[]')
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  } catch {
    return new Set()
  }
}

/** Stored budget figures with the linked ones worked out over them. */
export function effectiveBudget(
  year: number,
  stored: { category_id: string; plan_annual: number }[],
  linked: Map<string, MonthlyAmounts>,
  overrides: Set<string>,
): Map<string, EffectiveLine> {
  const out = new Map<string, EffectiveLine>(stored.map((s) => [s.category_id, { category_id: s.category_id, plan_annual: s.plan_annual, linked: linked.has(s.category_id) }]))
  for (const [category_id, monthly] of linked) {
    if (overrides.has(`${year}|${category_id}`) && out.has(category_id)) continue
    const total = [...monthly.values()].reduce((a, v) => a.plus(v), money(0))
    out.set(category_id, { category_id, plan_annual: total.toDecimalPlaces(4).toNumber(), linked: true, monthly })
  }
  return out
}

/** A year's linked lines (pay, bonus, loan repayments) saved month by month, so they stop following the settings. */
export interface FrozenYear {
  /** The day it was frozen, YYYY-MM-DD. */
  at: string
  /** Category id to month (YYYY-MM) to amount. */
  lines: Record<string, Record<string, number>>
}

/** The `budget_frozen` assumption: frozen years by year. Anything unreadable is left out rather than guessed. */
export function parseFrozen(text: unknown): Record<string, FrozenYear> {
  try {
    const v: unknown = JSON.parse(typeof text === 'string' && text !== '' ? text : '{}')
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
    const out: Record<string, FrozenYear> = {}
    for (const [year, raw] of Object.entries(v as Record<string, unknown>)) {
      const y = raw as Partial<FrozenYear> | null
      if (!/^\d{4}$/.test(year) || !y || typeof y.at !== 'string' || !y.lines || typeof y.lines !== 'object') continue
      const lines: FrozenYear['lines'] = {}
      for (const [id, months] of Object.entries(y.lines)) {
        const row: Record<string, number> = {}
        for (const [month, amount] of Object.entries(months ?? {})) if (/^\d{4}-\d{2}$/.test(month) && typeof amount === 'number' && Number.isFinite(amount)) row[month] = amount
        lines[id] = row
      }
      out[year] = { at: y.at, lines }
    }
    return out
  } catch {
    return {}
  }
}

export function freezeLinked(linked: Map<string, MonthlyAmounts>, at: string): FrozenYear {
  return { at, lines: Object.fromEntries([...linked].map(([id, months]) => [id, Object.fromEntries([...months].map(([month, v]) => [month, v.toDecimalPlaces(4).toNumber()]))])) }
}

export const thawLinked = (year: FrozenYear): Map<string, MonthlyAmounts> =>
  new Map(Object.entries(year.lines).map(([id, months]) => [id, new Map(Object.entries(months).map(([month, v]) => [month, money(v)]))]))

