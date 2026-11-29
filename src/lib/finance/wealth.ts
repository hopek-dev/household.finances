import Decimal from 'decimal.js'
import { money, type MoneyInput } from '@/lib/money'
import { compound, fv } from './fv'

export interface WealthStart {
  cash: MoneyInput
  investments: MoneyInput
  pensions: MoneyInput
  home: MoneyInput
  otherProperty: MoneyInput
  mortgage: MoneyInput
  studentLoans: MoneyInput
}

export interface PlannedSale {
  /** Month from now (1-12 = first year). */
  month: number
  /** Value of the asset today. */
  valueToday: MoneyInput
  /** Proceeds are invested; false when they repay the student loan (already in `studentLoanBalances`). */
  toInvestments: boolean
}

export interface WealthInput {
  start: WealthStart
  years: number
  rates: {
    cash: MoneyInput
    investment: MoneyInput
    pension: MoneyInput
    home: MoneyInput
    otherProperty: MoneyInput
    mortgage: MoneyInput
    inflation: MoneyInput
    incomeGrowth: MoneyInput
  }
  cashBufferMonths: number
  /** Plan monthly expenses (Budget!E55). It includes the Hope loan payment. */
  monthlyExpenses: MoneyInput
  /** Annual net savings (Budget!B59) and the part of it planned for investment (Budget!B63). */
  annualNetSavings: MoneyInput
  plannedInvestments: MoneyInput
  /** Change to each projection year's savings (year 1 first) from pay changes already known; the last repeats. */
  payChangeSavings?: MoneyInput[]
  /** Sum of your and employer pension contributions per month across all pots. */
  pensionContributionMonthly: MoneyInput
  mortgagePayment: MoneyInput
  /** Hope loan monthly payment and the month it is cleared; freed up after payoff. */
  hopeLoanPayment: MoneyInput
  hopeLoanPayoffMonth: number
  /** Student-loan balances at the end of years 0, 1, 2, ...; the last value repeats after the end. */
  studentLoanBalances: MoneyInput[]
  sales?: PlannedSale[]
  /**
   * 'workbook' subtracts a sale at today's value in year 1 (D4); 'sale-month' removes the asset at
   * its value in the sale month and invests that amount from then on.
   */
  saleMode?: 'sale-month' | 'workbook'
  /** 'legacy-late-years' reproduces the workbook's different formula for years 15-30 (D3), for diffing. */
  formula?: 'uniform' | 'legacy-late-years'
}

export interface WealthYear {
  year: number
  cash: Decimal
  investments: Decimal
  pensions: Decimal
  home: Decimal
  otherProperty: Decimal
  mortgage: Decimal
  studentLoans: Decimal
  liabilities: Decimal
  netWorth: Decimal
  realNetWorth: Decimal
}

const asYear = (year: number, v: Omit<WealthYear, 'year' | 'liabilities' | 'netWorth' | 'realNetWorth'>, infl: Decimal): WealthYear => {
  const liabilities = v.mortgage.plus(v.studentLoans)
  const netWorth = v.cash.plus(v.investments).plus(v.pensions).plus(v.home).plus(v.otherProperty).minus(liabilities)
  return { year, ...v, liabilities, netWorth, realNetWorth: netWorth.div(infl.plus(1).pow(year)) }
}

/**
 * Annual wealth projection (Wealth Growth Model rows 6-36), one formula for every year (D3).
 * Cash is held at `bufferMonths` of expenses and any surplus goes to investments.
 */
export function projectWealth(input: WealthInput): WealthYear[] {
  const { rates, start } = input
  const infl = money(rates.inflation)
  const ig = money(rates.incomeGrowth).plus(1)
  const S = money(input.annualNetSavings)
  const PI = money(input.plannedInvestments)
  const L = money(input.hopeLoanPayment)
  const PL = input.hopeLoanPayoffMonth
  const E = money(input.monthlyExpenses)
  const sales = input.sales ?? []
  const saleMode = input.saleMode ?? 'sale-month'
  const legacyLate = input.formula === 'legacy-late-years'
  const studentLoanAt = (t: number) => money(input.studentLoanBalances[Math.min(t, input.studentLoanBalances.length - 1)] ?? 0)

  let cash = money(start.cash)
  let inv = money(start.investments)
  let pen = money(start.pensions)
  let home = money(start.home)
  let other = money(start.otherProperty)
  let mortgage = money(start.mortgage)

  const out: WealthYear[] = [
    asYear(0, { cash, investments: inv, pensions: pen, home, otherProperty: other, mortgage, studentLoans: studentLoanAt(0) }, infl),
  ]

  const mrMonthly = money(rates.mortgage).div(12)
  for (let t = 1; t <= input.years; t++) {
    const growth = ig.pow(t - 1)
    const late = legacyLate && t >= 15
    const loanFreed = !late && 12 * t >= PL
    const buffer = money(input.cashBufferMonths).times(E.times(infl.plus(1).pow(t - 1)).minus(loanFreed ? L : 0))
    const freedMonths = late ? 0 : Math.max(0, Math.min(12, 12 * t - PL))
    const payChange = money(input.payChangeSavings?.[Math.min(t, input.payChangeSavings.length) - 1] ?? 0)
    const monthlyCash = S.plus(payChange).minus(PI).times(growth).plus(L.times(freedMonths)).div(12)

    const cashFv = fv(money(rates.cash).div(12), 12, monthlyCash, cash)
    const newCash = Decimal.min(buffer, cashFv)
    let newInv = fv(money(rates.investment).div(12), 12, PI.div(12).times(growth), inv).plus(Decimal.max(0, cashFv.minus(buffer)))
    const newPen = fv(money(rates.pension).div(12), 12, money(input.pensionContributionMonthly).times(growth), pen)
    home = compound(home, rates.home, 12)
    other = compound(other, rates.otherProperty, 12)
    mortgage = Decimal.max(0, fv(mrMonthly, 12, money(input.mortgagePayment).negated(), mortgage))

    for (const s of sales.filter((x) => Math.ceil(x.month / 12) === t)) {
      if (saleMode === 'workbook') {
        // Today's value comes off the grown balance; proceeds are added to investments at year end.
        other = Decimal.max(0, other.minus(s.valueToday))
        if (s.toInvestments) newInv = newInv.plus(s.valueToday)
      } else {
        const proceeds = compound(s.valueToday, rates.otherProperty, s.month)
        const stillHeld = compound(s.valueToday, rates.otherProperty, 12 * t)
        other = Decimal.max(0, other.minus(stillHeld))
        if (s.toInvestments) newInv = newInv.plus(compound(proceeds, rates.investment, 12 * t - s.month))
      }
    }

    cash = newCash
    inv = newInv
    pen = newPen
    out.push(asYear(t, { cash, investments: inv, pensions: pen, home, otherProperty: other, mortgage, studentLoans: studentLoanAt(t) }, infl))
  }
  return out
}
