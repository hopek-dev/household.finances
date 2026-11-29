import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'
import { computeTax, type TaxResult } from './tax'
import { pickTaxYear, taxParams, type TaxYearRow } from './model'

/**
 * Pay over time. The Income & Tax page holds each person's starting package; dated changes replace it from a month
 * on. Everything that needs salary or bonus reads it from here, worked out by UK tax year.
 *
 * Months stand for paydays: April's pay is the first of a UK tax year (paid after 5 April).
 */
export interface PayPackage {
  salary: number
  sacrificeMonthly: number
  bonus: number
  bonusSacrifice: number
  /** 1-12: the month the bonus is paid. */
  bonusMonth: number
}

export interface PayChange extends PayPackage {
  person: string
  /** First month paid at these figures, YYYY-MM. */
  from: string
}

export interface IncomeRow {
  person: string
  type: string
  gross_annual: number
  salary_sacrifice_monthly: number
  bonus_sacrifice_annual: number
  pay_month: number | null
}

export const DEFAULT_BONUS_MONTH = 6

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null)

/** The `pay_changes` assumption. Anything unreadable is left out rather than guessed. */
export function parsePayChanges(text: unknown): PayChange[] {
  try {
    const v: unknown = JSON.parse(typeof text === 'string' && text !== '' ? text : '[]')
    if (!Array.isArray(v)) return []
    return (v as Partial<PayChange>[])
      .filter(
        (c) =>
          typeof c?.person === 'string' &&
          typeof c.from === 'string' &&
          /^\d{4}-(0[1-9]|1[0-2])$/.test(c.from) &&
          [c.salary, c.sacrificeMonthly, c.bonus, c.bonusSacrifice].every((x) => num(x) !== null) &&
          Number.isInteger(c.bonusMonth) &&
          c.bonusMonth! >= 1 &&
          c.bonusMonth! <= 12,
      )
      .map((c) => c as PayChange)
      .sort((a, b) => a.from.localeCompare(b.from))
  } catch {
    return []
  }
}

/** The package before any dated change. */
export function startingPackage(income: IncomeRow[], person: string): PayPackage {
  const salary = income.find((r) => r.person === person && r.type === 'salary')
  const bonus = income.find((r) => r.person === person && r.type === 'bonus')
  return {
    salary: Number(salary?.gross_annual ?? 0),
    sacrificeMonthly: Number(salary?.salary_sacrifice_monthly ?? 0),
    bonus: Number(bonus?.gross_annual ?? 0),
    bonusSacrifice: Number(bonus?.bonus_sacrifice_annual ?? 0),
    bonusMonth: bonus?.pay_month ?? DEFAULT_BONUS_MONTH,
  }
}

/** The package in force in a month (YYYY-MM). */
export function packageAt(income: IncomeRow[], changes: PayChange[], person: string, month: string): PayPackage {
  const mine = changes.filter((c) => c.person === person && c.from <= month).sort((a, b) => a.from.localeCompare(b.from))
  return mine.at(-1) ?? startingPackage(income, person)
}

/** The UK tax year (named by the year it starts) that a payday month belongs to. */
export const taxYearOfMonth = (month: string): number => Number(month.slice(0, 4)) - (Number(month.slice(5, 7)) >= 4 ? 0 : 1)

/** April to March. */
export const taxYearMonths = (start: number): string[] =>
  Array.from({ length: 12 }, (_, i) => `${i < 9 ? start : start + 1}-${String(((i + 3) % 12) + 1).padStart(2, '0')}`)

export interface PayMonth {
  month: string
  /** Annual salary in force. */
  salary: number
  /** Take-home from salary this month. */
  netSalary: Decimal
  /** Take-home from a bonus paid this month. */
  netBonus: Decimal
}

export interface TaxYearPay {
  /** Tax and NI on what is actually paid in the year. */
  result: TaxResult
  /** Salary plus bonus before sacrifice. */
  gross: Decimal
  months: PayMonth[]
}

/**
 * One person's UK tax year. Tax is worked out on the year's actual totals. Each month's share of the salary deductions
 * follows the rate of salary in force that month, so the months add back to the year exactly.
 */
export function payForTaxYear(params: ReturnType<typeof taxParams>, income: IncomeRow[], changes: PayChange[], person: string, start: number): TaxYearPay {
  const packages = taxYearMonths(start).map((month) => ({ month, p: packageAt(income, changes, person, month) }))
  const total = (value: (x: (typeof packages)[number]) => MoneyInput) => packages.reduce((a, x) => a.plus(value(x)), money(0))
  const paysBonus = (x: (typeof packages)[number]) => Number(x.month.slice(5, 7)) === x.p.bonusMonth
  const salary = total((x) => money(x.p.salary).div(12)).toDecimalPlaces(6)
  const sacrificed = total((x) => x.p.sacrificeMonthly)
  const bonus = total((x) => (paysBonus(x) ? x.p.bonus : 0))
  const bonusSacrifice = total((x) => (paysBonus(x) ? x.p.bonusSacrifice : 0))
  const result = computeTax(params, { salary, bonus, salarySacrificeMonthly: sacrificed.div(12), bonusSacrifice })

  // Deductions each month would carry if its salary ran all year.
  const atRate = packages.map((x) => {
    const r = computeTax(params, { salary: x.p.salary, bonus: 0, salarySacrificeMonthly: x.p.sacrificeMonthly })
    return r.salaryOnly.incomeTax.plus(r.salaryOnly.ni).div(12)
  })
  const rateTotal = atRate.reduce((a, d) => a.plus(d), money(0))
  const salaryDeductions = result.salaryOnly.incomeTax.plus(result.salaryOnly.ni)
  const netBonusGross = bonus.minus(bonusSacrifice)

  const months = packages.map((x, i): PayMonth => {
    const share = rateTotal.isZero() ? money(0) : atRate[i]!.times(salaryDeductions).div(rateTotal)
    const mine = paysBonus(x) ? money(x.p.bonus).minus(x.p.bonusSacrifice) : money(0)
    return {
      month: x.month,
      salary: x.p.salary,
      netSalary: money(x.p.salary).div(12).minus(x.p.sacrificeMonthly).minus(share),
      netBonus: netBonusGross.isZero() ? money(0) : result.netBonus.times(mine).div(netBonusGross),
    }
  })
  return { result, gross: salary.plus(bonus), months }
}

/** Take-home for any run of months, each taken from its own UK tax year (with the latest rates held at or before it). */
export function payByMonth<T extends TaxYearRow>(months: string[], income: IncomeRow[], changes: PayChange[], person: string, taxYears: T[]): Map<string, PayMonth> {
  const out = new Map<string, PayMonth>()
  for (const year of new Set(months.map(taxYearOfMonth))) {
    const row = pickTaxYear(taxYears, `${year}-06-01`)
    if (!row) continue
    for (const m of payForTaxYear(taxParams(row), income, changes, person, year).months) if (months.includes(m.month)) out.set(m.month, m)
  }
  return out
}
