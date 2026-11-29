import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'

/** Interest accrues daily over a fixed 30.4-day month (Student Loan Analysis!L31). */
const DAYS_PER_MONTH = 30.4

export interface AssetSale {
  /** Month number (1 = first schedule month) in which the proceeds arrive. */
  month: number
  proceeds: MoneyInput
  /** Proceeds repay loan 1 principal ("Debt Paydown" scenario); otherwise they are invested. */
  toLoan: boolean
}

export interface ExtraPayment {
  month: number
  amount: MoneyInput
  /** Split across both loans by balance (default), or all to one loan. */
  allocation?: 'pro_rata' | 'loan1' | 'loan2'
}

export interface HopeLoanInput {
  /** Opening GBP balances of the two UAS loans (USD balance x FX). */
  loan1: MoneyInput
  loan2: MoneyInput
  annualRate: MoneyInput
  monthlyPayment: MoneyInput
  /** Lump sum paid every 12 months from `firstLumpMonth` (the May lump). */
  annualLump: MoneyInput
  /** Schedule month of the first lump; the workbook's schedule starts in June, so its first May is month 12. Default 12. */
  firstLumpMonth?: number
  sales?: AssetSale[]
  /** Lump sums set for particular schedule months: replaces the May lump in that month, or adds one in any other. */
  lumpOverrides?: Record<number, MoneyInput>
  /** One-off extra payments on top of the schedule, in the given schedule month (1 = first month). */
  extraPayments?: ExtraPayment[]
  /** From `fromMonth` on, the monthly payment is `monthly` (the latest step that applies wins; before any step, `monthlyPayment`). */
  paymentSteps?: { fromMonth: number; monthly: MoneyInput }[]
  /** After the last sale, scenario "Debt Paydown" drops to these per-loan payments. */
  paymentAfterSales?: { loan1: MoneyInput; loan2: MoneyInput }
  months?: number
}

export interface HopeLoanMonth {
  month: number
  interest: Decimal
  principal: Decimal
  payment: Decimal
  closing: Decimal
  loan1Closing: Decimal
  loan2Closing: Decimal
  /** The scheduled lump sum for this month (May, or one set for the month). */
  lump: Decimal
}

export interface HopeLoanResult {
  months: HopeLoanMonth[]
  totalInterest: Decimal
  totalPrincipal: Decimal
  totalPaid: Decimal
  loan1Interest: Decimal
  loan2Interest: Decimal
  /** First month in which the combined closing balance is 0 (workbook MATCH(0, closing, 0)). */
  monthsToPayoff: number
  /** Closing balance after months 12, 24, ... (June to May years); index 0 is the opening balance. */
  yearEndBalances: Decimal[]
}

interface LoanState {
  open: Decimal
  share: Decimal
  interest: Decimal
  principal: Decimal
  closing: Decimal
}

/** Hope's USD loan modelled in GBP as two loans that share the monthly payment pro rata (Student Loan Analysis!B:O). */
export function amortiseHopeLoan(input: HopeLoanInput): HopeLoanResult {
  const loan1 = money(input.loan1)
  const loan2 = money(input.loan2)
  const total = loan1.plus(loan2)
  const daily = money(input.annualRate).div(365)
  const sales = input.sales ?? []
  const lastSale = sales.reduce((m, s) => Math.max(m, s.month), 0)
  const debtPaydown = sales.some((s) => s.toLoan) && input.paymentAfterSales !== undefined
  const horizon = input.months ?? 120
  const firstLump = input.firstLumpMonth ?? 12
  const extras = input.extraPayments ?? []
  const steps = [...(input.paymentSteps ?? [])].sort((a, b) => a.fromMonth - b.fromMonth)

  const loans: LoanState[] = [
    { open: loan1, share: loan1.div(total), interest: money(0), principal: money(0), closing: loan1 },
    { open: loan2, share: loan2.div(total), interest: money(0), principal: money(0), closing: loan2 },
  ]
  const out: HopeLoanMonth[] = []
  let loan1Interest = money(0)
  let loan2Interest = money(0)

  const lumpIn = (t: number, isMay: boolean) => money(input.lumpOverrides?.[t] ?? (isMay ? input.annualLump : 0))

  for (let t = 1; t <= horizon; t++) {
    const isMay = t >= firstLump && (t - firstLump) % 12 === 0
    loans.forEach((l, idx) => {
      const o = l.closing
      const lump = l.share.times(lumpIn(t, isMay))
      // Only loan 1 receives sale proceeds.
      const sale = idx === 0 ? sales.filter((s) => s.toLoan && s.month === t).reduce((a, s) => a.plus(s.proceeds), money(0)) : money(0)
      if (o.lte(0)) {
        l.open = o
        l.interest = money(0)
        l.principal = money(0)
        l.closing = Decimal.max(0, o)
        return
      }
      // A one-off extra payment lands like the May lump: interest is charged on the balance after it.
      const extra = extras
        .filter((e) => e.month === t)
        .reduce((a, e) => {
          const alloc = e.allocation ?? 'pro_rata'
          if (alloc === 'pro_rata') return a.plus(l.share.times(e.amount))
          return (alloc === 'loan1' && idx === 0) || (alloc === 'loan2' && idx === 1) ? a.plus(e.amount) : a
        }, money(0))
      const interest = Decimal.max(0, o.minus(lump).minus(sale).minus(extra)).times(daily).times(DAYS_PER_MONTH)
      const step = [...steps].reverse().find((x) => x.fromMonth <= t)
      const monthlyNow = step ? money(step.monthly) : money(input.monthlyPayment)
      const target =
        debtPaydown && t > lastSale && input.paymentAfterSales
          ? money(idx === 0 ? input.paymentAfterSales.loan1 : input.paymentAfterSales.loan2)
          : l.share.times(monthlyNow)
      const principal = Decimal.min(o, Decimal.max(0, target.minus(interest)).plus(lump).plus(sale).plus(extra))
      l.open = o
      l.interest = interest
      l.principal = principal
      l.closing = Decimal.max(0, o.minus(principal))
    })
    loan1Interest = loan1Interest.plus(loans[0]!.interest)
    loan2Interest = loan2Interest.plus(loans[1]!.interest)
    const interest = loans[0]!.interest.plus(loans[1]!.interest)
    const principal = loans[0]!.principal.plus(loans[1]!.principal)
    out.push({
      lump: lumpIn(t, isMay),
      month: t,
      interest,
      principal,
      payment: interest.plus(principal),
      closing: loans[0]!.closing.plus(loans[1]!.closing),
      loan1Closing: loans[0]!.closing,
      loan2Closing: loans[1]!.closing,
    })
  }

  const firstZero = out.findIndex((m) => m.closing.isZero())
  const totalInterest = out.reduce((a, m) => a.plus(m.interest), money(0))
  const totalPrincipal = out.reduce((a, m) => a.plus(m.principal), money(0))
  const yearEndBalances = [total]
  for (let y = 12; y <= horizon; y += 12) yearEndBalances.push(out[y - 1]!.closing)

  return {
    months: out,
    totalInterest,
    totalPrincipal,
    totalPaid: totalInterest.plus(totalPrincipal),
    loan1Interest,
    loan2Interest,
    monthsToPayoff: firstZero === -1 ? horizon : firstZero + 1,
    yearEndBalances,
  }
}

export interface VanessaLoanInput {
  balance: MoneyInput
  annualRate: MoneyInput
  monthlyPayment: MoneyInput
  /**
   * Schedule month (1 = first) from which Vanessa pays, whatever Hope is doing. `null` means no start has been
   * decided yet, so she does not pay and her interest is added to the balance.
   */
  startMonth?: number | null
  /**
   * The workbook's old rule, kept only to reproduce its cached figures in tests: pay only in months when Hope's
   * combined closing balance is 0 or less. Used only when `startMonth` is not given.
   */
  hopeClosing?: MoneyInput[]
  months?: number
}

export interface VanessaLoanResult {
  /** Interest, principal (negative while interest is capitalised) and closing per month. */
  months: { interest: Decimal; principal: Decimal; closing: Decimal }[]
  totalInterest: Decimal
  totalPrincipal: Decimal
  totalPaid: Decimal
  /** Months in which principal is repaid (workbook COUNTIF(principal > 0)). */
  monthsPaying: number
  yearEndBalances: Decimal[]
}

/**
 * Vanessa's GBP loan, 5% accrued monthly (Student Loan Analysis!S:V). Repayments begin in the month the household
 * chooses (`startMonth`), independent of Hope's loans; with no start decided she does not pay.
 */
export function amortiseVanessaLoan(input: VanessaLoanInput): VanessaLoanResult {
  const horizon = input.months ?? 240
  const monthlyRate = money(input.annualRate).div(12)
  const months: VanessaLoanResult['months'] = []
  let balance = money(input.balance)

  for (let t = 0; t < horizon; t++) {
    const opening = balance
    let paying = false
    if (input.startMonth !== undefined) paying = input.startMonth !== null && t + 1 >= input.startMonth
    else if (input.hopeClosing) {
      const hope = input.hopeClosing[Math.min(t, input.hopeClosing.length - 1)]
      paying = hope !== undefined && money(hope).lte(0)
    }
    const interest = opening.lte(0) ? money(0) : opening.times(monthlyRate)
    const principal = opening.lte(0) ? money(0) : Decimal.min(opening, (paying ? money(input.monthlyPayment) : money(0)).minus(interest))
    balance = Decimal.max(0, opening.minus(principal))
    months.push({ interest, principal, closing: balance })
  }

  const totalInterest = months.reduce((a, m) => a.plus(m.interest), money(0))
  const totalPrincipal = months.reduce((a, m) => a.plus(m.principal), money(0))
  const yearEndBalances = [money(input.balance)]
  for (let y = 12; y <= horizon; y += 12) yearEndBalances.push(months[y - 1]!.closing)

  return {
    months,
    totalInterest,
    totalPrincipal,
    totalPaid: totalInterest.plus(totalPrincipal),
    monthsPaying: months.filter((m) => m.principal.gt(0)).length,
    yearEndBalances,
  }
}

export interface PayoffScenario {
  monthly: Decimal
  lump: Decimal
  totalInterest: Decimal
  totalPaid: Decimal
}

export interface PayoffScenarios {
  a: PayoffScenario
  b: PayoffScenario
  c: PayoffScenario
  d: PayoffScenario
  e: PayoffScenario
  /** Annual outlay needed to meet the target with monthly payments only, against the current outlay. */
  extraCash: { currentOutlay: Decimal; requiredOutlay: Decimal; extraPerYear: Decimal; extraPerMonth: Decimal }
}

/**
 * Payoff scenarios for Hope's loan over `targetMonths` (Student Loan Analysis!D8:J22).
 * Lump-sum scenarios pay `lump` every 12th month up to the target (the workbook caps at k = 10).
 */
export function payoffScenarios(input: {
  balance: MoneyInput
  annualRate: MoneyInput
  targetMonths: number
  currentMonthly: MoneyInput
  currentLump: MoneyInput
  /** Lumps tried in scenarios B, D and E. */
  lumps?: [MoneyInput, MoneyInput, MoneyInput]
  /** Month of the first lump (default 12, as the workbook); later lumps follow every 12 months. */
  firstLumpMonth?: number
}): PayoffScenarios {
  const B = money(input.balance)
  const n = input.targetMonths
  const i = money(input.annualRate).div(12)
  const annuity = money(1).minus(i.plus(1).pow(-n)).div(i)
  const first = input.firstLumpMonth ?? 12
  let discountedLumpYears = money(0)
  let lumpCount = 0
  for (let k = 1; k <= 10; k++) {
    const month = first + 12 * (k - 1)
    if (month > n) break
    discountedLumpYears = discountedLumpYears.plus(i.plus(1).pow(-month))
    lumpCount++
  }
  const [lb, ld, le] = (input.lumps ?? [5000, 10000, 15000]).map((l) => money(l)) as [Decimal, Decimal, Decimal]

  const make = (monthly: Decimal, lump: Decimal): PayoffScenario => {
    const totalPaid = monthly.times(n).plus(lump.times(lumpCount))
    return { monthly, lump, totalPaid, totalInterest: totalPaid.minus(B) }
  }
  const withLump = (lump: Decimal) => make(B.minus(lump.times(discountedLumpYears)).div(annuity), lump)

  const a = make(B.div(annuity), money(0))
  const currentMonthly = money(input.currentMonthly)
  const c = make(currentMonthly, B.minus(currentMonthly.times(annuity)).div(discountedLumpYears))

  const currentOutlay = currentMonthly.times(12).plus(input.currentLump)
  const requiredOutlay = a.totalPaid.div(n / 12)
  const extraPerYear = requiredOutlay.minus(currentOutlay)
  return {
    a,
    b: withLump(lb),
    c,
    d: withLump(ld),
    e: withLump(le),
    extraCash: { currentOutlay, requiredOutlay, extraPerYear, extraPerMonth: extraPerYear.div(12) },
  }
}
