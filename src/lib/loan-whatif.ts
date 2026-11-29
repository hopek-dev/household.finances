import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'
import { loanPlan, scheduleMonthLabel, type ExtraPayment, type LoanPlan, type LoanPlanInput } from '@/lib/finance'

/** What the person typed. Empty strings mean "leave as today's plan". */
export interface WhatIfInputs {
  oneOffs: { id: string; month: string; amount: string; allocation: 'pro_rata' | 'loan1' | 'loan2' }[]
  /** "From this month the monthly payment is X" (0 pauses payments). Later rows win. */
  changes: { id: string; from: string; monthly: string }[]
  monthly: string
  lump: string
  /** Annual rate as a percentage, e.g. 5.2. */
  ratePct: string
  vanessaMonthly: string
  /** When Vanessa starts paying: as set in Settings, from a chosen month, or not at all yet. */
  vanessaStartMode: 'settings' | 'month' | 'none'
  vanessaStart: string
  /** GBP per USD, e.g. 0.74 (changes the pound value of the USD loans). */
  fx: string
}

export const EMPTY_WHATIF: WhatIfInputs = { oneOffs: [], changes: [], monthly: '', lump: '', ratePct: '', vanessaMonthly: '', vanessaStartMode: 'settings', vanessaStart: '', fx: '' }

/** Schedule month number (1 = the start month) for a YYYY-MM month, or null if it is not a month or is before the start. */
export function monthIndex(start: string, ym: string): number | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym) || !/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) return null
  const n = (Number(ym.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + (Number(ym.slice(5, 7)) - Number(start.slice(5, 7))) + 1
  return n >= 1 ? n : null
}

/** The first occurrence of a calendar month (1-12) on or after the schedule start, as YYYY-MM. */
export function nextMonthNamed(start: string, calendarMonth: number): string {
  const y = Number(start.slice(0, 4))
  const m = Number(start.slice(5, 7))
  const year = calendarMonth >= m ? y : y + 1
  return `${year}-${String(calendarMonth).padStart(2, '0')}`
}

export interface ParsedWhatIf {
  overrides: Pick<LoanPlanInput, 'hopeMonthly' | 'annualLump' | 'hopeRate' | 'vanessaMonthly' | 'vanessaStart' | 'extraPayments' | 'paymentSteps'>
  fx: number | null
  errors: string[]
}

const MAX_MONTH = 240

export function parseWhatIf(i: WhatIfInputs, start: string): ParsedWhatIf {
  const errors: string[] = []
  const overrides: ParsedWhatIf['overrides'] = {}
  const number = (raw: string, what: string, opts: { min?: number; positive?: boolean } = {}): number | null => {
    if (raw.trim() === '') return null
    const v = Number(raw)
    if (!Number.isFinite(v) || (opts.positive && v <= 0) || (opts.min !== undefined && v < opts.min)) {
      errors.push(`${what}: enter ${opts.positive ? 'a number above 0' : `a number${opts.min !== undefined ? ` of at least ${opts.min}` : ''}`}.`)
      return null
    }
    return v
  }

  const monthly = number(i.monthly, 'Monthly payment', { min: 0 })
  if (monthly !== null) overrides.hopeMonthly = monthly
  const lump = number(i.lump, 'May lump sum', { min: 0 })
  if (lump !== null) overrides.annualLump = lump
  const rate = number(i.ratePct, 'Interest rate', { min: 0 })
  if (rate !== null) overrides.hopeRate = new Decimal(rate).div(100).toNumber()
  const vm = number(i.vanessaMonthly, "Vanessa's monthly payment", { min: 0 })
  if (vm !== null) overrides.vanessaMonthly = vm
  if (i.vanessaStartMode === 'none') overrides.vanessaStart = null
  else if (i.vanessaStartMode === 'month') {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(i.vanessaStart)) errors.push("Vanessa's start: choose a month.")
    else overrides.vanessaStart = i.vanessaStart
  }
  const fx = number(i.fx, 'USD rate', { positive: true })

  const extras: ExtraPayment[] = []
  for (const o of i.oneOffs) {
    const m = monthIndex(start, o.month)
    const amount = Number(o.amount)
    if (m === null || m > MAX_MONTH) errors.push(`One-off payment: choose a month from ${start} onwards.`)
    else if (!Number.isFinite(amount) || amount <= 0 || o.amount.trim() === '') errors.push(`One-off payment in ${o.month}: enter an amount above 0.`)
    else extras.push({ month: m, amount, allocation: o.allocation })
  }
  if (extras.length > 0) overrides.extraPayments = extras

  const steps: { fromMonth: number; monthly: number }[] = []
  for (const c of i.changes) {
    const m = monthIndex(start, c.from)
    const amount = Number(c.monthly)
    if (m === null || m > MAX_MONTH) errors.push(`Payment change: choose a month from ${start} onwards.`)
    else if (!Number.isFinite(amount) || amount < 0 || c.monthly.trim() === '') errors.push(`Payment change from ${c.from}: enter an amount of 0 or more.`)
    else steps.push({ fromMonth: m, monthly: amount })
  }
  if (steps.length > 0) overrides.paymentSteps = steps

  return { overrides, fx, errors }
}

export interface PlanBase {
  loan1Usd: MoneyInput
  loan2Usd: MoneyInput
  /** Today's GBP per USD. */
  usdRate: MoneyInput
  vanessaGbp: MoneyInput | null
  assumptions: LoanPlanInput['assumptions']
  sales: LoanPlanInput['sales']
  today: string
}

export function buildPlan(base: PlanBase, parsed?: ParsedWhatIf): LoanPlan {
  const rate = parsed?.fx ?? base.usdRate
  return loanPlan({
    hopeLoan1Gbp: money(base.loan1Usd).times(rate),
    hopeLoan2Gbp: money(base.loan2Usd).times(rate),
    vanessaGbp: base.vanessaGbp,
    assumptions: base.assumptions,
    sales: base.sales,
    today: base.today,
    ...(parsed?.overrides ?? {}),
  })
}

export interface PlanSummary {
  hopeMonths: number
  hopeCleared: string
  hopeInterest: Decimal
  hopePaid: Decimal
  /** Schedule month in which Vanessa's balance reaches zero, or null if not within 20 years. */
  vanessaMonth: number | null
  vanessaCleared: string | null
  /** In words: the month she is cleared, "not within 20 years", or "no balance". */
  vanessaStatus: string
  /** The month her payments begin (YYYY-MM), or null while no start has been decided. */
  vanessaStart: string | null
  vanessaInterest: Decimal
  vanessaPaid: Decimal
  totalInterest: Decimal
  totalPaid: Decimal
}

export function summarisePlan(plan: LoanPlan): PlanSummary {
  const v = plan.vanessa
  const vm = v ? v.months.findIndex((m) => m.closing.isZero()) + 1 : 0
  const vanessaMonth = vm > 0 ? vm : null
  return {
    hopeMonths: plan.hope.monthsToPayoff,
    hopeCleared: scheduleMonthLabel(plan.start, plan.hope.monthsToPayoff),
    hopeInterest: plan.hope.totalInterest,
    hopePaid: plan.hope.totalPaid,
    vanessaMonth,
    vanessaCleared: vanessaMonth ? scheduleMonthLabel(plan.start, vanessaMonth) : null,
    vanessaStatus: !v ? 'no balance' : vanessaMonth ? scheduleMonthLabel(plan.start, vanessaMonth) : plan.vanessaStartMonth ? 'not within 20 years' : 'not paying yet',
    vanessaStart: plan.vanessaStartMonth ? scheduleMonthLabel(plan.start, plan.vanessaStartMonth) : null,
    vanessaInterest: v?.totalInterest ?? money(0),
    vanessaPaid: v?.totalPaid ?? money(0),
    totalInterest: plan.hope.totalInterest.plus(v?.totalInterest ?? 0),
    totalPaid: plan.hope.totalPaid.plus(v?.totalPaid ?? 0),
  }
}

/** Both loans' combined balance at the end of each schedule month, 1..months. */
export function combinedBalance(plan: LoanPlan, months: number): Decimal[] {
  return Array.from({ length: months }, (_, i) => (plan.hope.months[i]?.closing ?? money(0)).plus(plan.vanessa?.months[i]?.closing ?? 0))
}

export interface ImpactCell {
  amount: number
  month: number
  interestSaved: Decimal
  monthsSaved: number
}

/** What a single one-off payment saves against today's plan, for each amount and timing. */
export function impactGrid(base: PlanBase, amounts: number[], months: number[], allocation: ExtraPayment['allocation'] = 'pro_rata'): ImpactCell[][] {
  const plain = summarisePlan(buildPlan(base))
  return amounts.map((amount) =>
    months.map((month) => {
      const s = summarisePlan(buildPlan(base, { overrides: { extraPayments: [{ month, amount, ...(allocation ? { allocation } : {}) }] }, fx: null, errors: [] }))
      return { amount, month, interestSaved: plain.totalInterest.minus(s.totalInterest), monthsSaved: plain.hopeMonths - s.hopeMonths }
    }),
  )
}

/** YYYY-MM plus (or minus) a number of months. */
export function addMonthsYm(ym: string, n: number): string {
  const total = Number(ym.slice(0, 4)) * 12 + (Number(ym.slice(5, 7)) - 1) + n
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`
}
