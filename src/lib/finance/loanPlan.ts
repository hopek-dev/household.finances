import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'
import { amortiseHopeLoan, amortiseVanessaLoan, type AssetSale, type ExtraPayment, type HopeLoanResult, type VanessaLoanResult } from './loans'
import { numAssumption, scheduleMonthIndex, scheduleStartMonth } from './model'

/** The `hope_lump_overrides` assumption: JSON of month (YYYY-MM) to that month's lump sum in pounds. Bad entries are ignored. */
export function parseLumpOverrides(text: unknown): Record<string, number> {
  if (typeof text !== 'string' || text === '') return {}
  try {
    const raw: unknown = JSON.parse(text)
    if (!raw || typeof raw !== 'object') return {}
    return Object.fromEntries(
      Object.entries(raw).filter((e): e is [string, number] => /^\d{4}-(0[1-9]|1[0-2])$/.test(e[0]) && typeof e[1] === 'number' && Number.isFinite(e[1]) && e[1] >= 0),
    )
  } catch {
    return {}
  }
}

export interface LoanPlanInput {
  /** Hope's two UAS loans in pounds (USD balance x the USD rate). */
  hopeLoan1Gbp: MoneyInput
  hopeLoan2Gbp: MoneyInput
  /** Vanessa's balance in pounds, or null when she has no loan account. */
  vanessaGbp: MoneyInput | null
  assumptions: Map<string, Decimal | string>
  /** Planned asset sales (proceeds in pounds, month = schedule month); only used when the scenario is debt paydown. */
  sales: { proceeds: MoneyInput; sale_month: number }[]
  /** Today, YYYY-MM-DD: schedules start the following month. */
  today: string
  /** Hope's rate override (for what-ifs); defaults to the hope_loan_rate assumption. */
  hopeRate?: MoneyInput
  /** What-if overrides; anything left out uses the assumptions. */
  hopeMonthly?: MoneyInput
  annualLump?: MoneyInput
  vanessaMonthly?: MoneyInput
  /**
   * What-if: the month (YYYY-MM) Vanessa starts paying. `null` forces "not started"; leaving it out uses the
   * `vanessa_loan_start` assumption (blank or absent = not decided yet).
   */
  vanessaStart?: string | null
  /** One-off extra payments on Hope's loans (schedule months) and changes to her monthly payment from a month on. */
  extraPayments?: ExtraPayment[]
  paymentSteps?: { fromMonth: number; monthly: MoneyInput }[]
}

export interface LoanPlan {
  /** First schedule month, YYYY-MM. */
  start: string
  /** Schedule month in which the first May lump falls. */
  firstLumpMonth: number
  scenario: 'debt_paydown' | 'stocks_shares'
  monthlyPayment: Decimal
  annualLump: Decimal
  rate: Decimal
  /** Schedule month Vanessa's payments begin, or null while no start date has been decided. */
  vanessaStartMonth: number | null
  hope: HopeLoanResult
  vanessa: VanessaLoanResult | null
}

/** The Hope and Vanessa loan schedules as the workbook's Student Loan Analysis tab builds them, with the lump aligned to May. */
export function loanPlan(i: LoanPlanInput): LoanPlan {
  const a = i.assumptions
  const start = scheduleStartMonth(i.today)
  const firstLumpMonth = ((5 - Number(start.slice(5, 7)) + 12) % 12) + 1
  const scenario = a.get('asset_sale_scenario') === 'debt_paydown' ? 'debt_paydown' : 'stocks_shares'
  const sales: AssetSale[] =
    scenario === 'debt_paydown' ? i.sales.filter((s) => money(s.proceeds).gt(0)).map((s) => ({ month: s.sale_month, proceeds: s.proceeds, toLoan: true })) : []
  const monthlyPayment = i.hopeMonthly !== undefined ? money(i.hopeMonthly) : numAssumption(a, 'hope_loan_monthly_payment')
  const annualLump = i.annualLump !== undefined ? money(i.annualLump) : numAssumption(a, 'hope_loan_annual_lump')
  const rate = i.hopeRate !== undefined ? money(i.hopeRate) : numAssumption(a, 'hope_loan_rate')

  // Lumps set for particular months. Months already past are history, so they are left out.
  const lumpOverrides: Record<number, number> = {}
  for (const [month, amount] of Object.entries(parseLumpOverrides(a.get('hope_lump_overrides')))) {
    const n = month >= start ? scheduleMonthIndex(start, month) : null
    if (n !== null) lumpOverrides[n] = amount
  }

  const hope = amortiseHopeLoan({
    lumpOverrides,
    loan1: i.hopeLoan1Gbp,
    loan2: i.hopeLoan2Gbp,
    annualRate: rate,
    monthlyPayment,
    annualLump,
    firstLumpMonth,
    sales,
    ...(i.extraPayments ? { extraPayments: i.extraPayments } : {}),
    ...(i.paymentSteps ? { paymentSteps: i.paymentSteps } : {}),
    paymentAfterSales: { loan1: numAssumption(a, 'loan1_payment_after_sales'), loan2: numAssumption(a, 'loan2_payment_after_sales') },
    months: 240,
  })
  // Vanessa's payments begin on a date the household decides, independent of Hope's loans. Until one is set she
  // does not pay and her interest is added to her balance.
  const startText = i.vanessaStart !== undefined ? i.vanessaStart : typeof a.get('vanessa_loan_start') === 'string' ? (a.get('vanessa_loan_start') as string) : ''
  const vanessaStartMonth = startText ? scheduleMonthIndex(start, startText) : null
  const vanessa =
    i.vanessaGbp !== null && money(i.vanessaGbp).gt(0)
      ? amortiseVanessaLoan({
          balance: i.vanessaGbp,
          annualRate: numAssumption(a, 'vanessa_loan_rate'),
          monthlyPayment: i.vanessaMonthly !== undefined ? i.vanessaMonthly : numAssumption(a, 'vanessa_loan_monthly_payment'),
          startMonth: vanessaStartMonth,
        })
      : null
  return { start, firstLumpMonth, scenario, monthlyPayment, annualLump, rate, vanessaStartMonth, hope, vanessa }
}

/** Combined student-loan balance at the end of each model year (0 = today), for the wealth model. */
export function studentLoanYearEnds(plan: LoanPlan, years: number): Decimal[] {
  return Array.from({ length: years + 1 }, (_, y) => {
    const h = plan.hope.yearEndBalances[y] ?? money(0)
    const v = plan.vanessa ? (plan.vanessa.yearEndBalances[Math.min(y, plan.vanessa.yearEndBalances.length - 1)] ?? money(0)) : money(0)
    return h.plus(v)
  })
}
