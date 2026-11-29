import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'
import { computeTax } from './tax'
import { budgetMonths } from './budgetActuals'
import { parseLumpOverrides } from './loanPlan'
import { pickTaxYear, taxParams } from './model'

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

  // The tax year that starts in this budget year (or the latest before it).
  const taxYear = pickTaxYear(i.taxYears as (Parameters<typeof taxParams>[0] & { start_year: number })[], `${i.year}-06-01`)
  if (taxYear) {
    for (const person of ['Hope', 'Vanessa']) {
      const salary = i.income.find((r) => r.person === person && r.type === 'salary')
      const bonus = i.income.find((r) => r.person === person && r.type === 'bonus')
      if (!salary && !bonus) continue
      const result = computeTax(taxParams(taxYear), {
        salary: salary?.gross_annual ?? 0,
        bonus: bonus?.gross_annual ?? 0,
        salarySacrificeMonthly: salary?.salary_sacrifice_monthly ?? 0,
        bonusSacrifice: bonus?.bonus_sacrifice_annual ?? 0,
      })
      set(`Salary - ${person}`, () => result.netSalary.div(12))
      const payMonth = bonus?.pay_month ?? 6
      set(`Bonus - ${person}`, (m) => (Number(m.slice(5, 7)) === payMonth ? result.netBonus : 0))
    }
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
