import { describe, expect, it } from 'vitest'
import { computeTax, effectiveRate, TAX_2025_26 } from './tax'
import { amortiseHopeLoan, amortiseVanessaLoan } from './loans'
import { money } from '@/lib/money'
import { projectWealth, type WealthInput } from './wealth'
import workbookColumnF from './__fixtures__/workbook-hope-closing-column.json'

const usd = 0.7416
const hope = amortiseHopeLoan({
  loan1: 64936.19 * usd,
  loan2: 66708.86 * usd,
  annualRate: 0.048821722629055715,
  monthlyPayment: 1500,
  annualLump: 10000,
  months: 240,
})
// Vanessa's cached balances depend on the workbook's column-F quirk (D13), so use the same input.
const vanessa = amortiseVanessaLoan({ balance: 14300, annualRate: 0.05, monthlyPayment: 170, hopeClosing: workbookColumnF, months: 240 })
// Combined student-loan balance at each year end; the workbook reuses year 20 beyond its schedule.
const loanBalances = Array.from({ length: 31 }, (_, y) =>
  (hope.yearEndBalances[y] ?? money(0)).plus(vanessa.yearEndBalances[Math.min(y, 20)] ?? 0),
)

const base: WealthInput = {
  start: {
    cash: 12000,
    investments: 53619.5216,
    pensions: 170263.72,
    home: 531000,
    otherProperty: 46721.6036,
    mortgage: 444000,
    studentLoans: 111927.96908,
  },
  years: 30,
  rates: { cash: 0.02, investment: 0.1, pension: 0.1, home: 0.03, otherProperty: 0.03, mortgage: 0.0506, inflation: 0.02, incomeGrowth: 0.05 },
  cashBufferMonths: 3,
  monthlyExpenses: 75596.9 / 12,
  annualNetSavings: 29633.14,
  plannedInvestments: 20119.04,
  pensionContributionMonthly: 1432.29,
  mortgagePayment: 2183.45,
  hopeLoanPayment: 1500,
  hopeLoanPayoffMonth: 48,
  studentLoanBalances: loanBalances,
  sales: [{ month: 6, valueToday: 26721.6, toInvestments: true }],
  saleMode: 'workbook',
}

// Wealth Growth Model cached values, Stocks & Shares scenario (workbook-logic.md section 3.6).
const golden: Record<number, number[]> = {
  // cash, investments, pensions, home, other, mortgage, student loans, NW
  1: [18899.225, 109967.84, 206090.09, 547150.87, 21421.08, 440177.15, 89082.61, 374269.36],
  2: [19277.21, 153688.91, 246567.83, 563792.99, 22072.62, 436156.31, 65098.16, 504145.1],
  3: [19662.75, 203598.34, 292228.99, 580941.29, 22743.99, 431927.24, 39917.82, 647330.31],
  5: [15957.13, 348022.95, 401525.78, 616818.51, 24148.59, 422800.67, 16085.93, 967586.35],
  10: [18086.32, 948026.07, 815560.94, 716506.73, 28051.4, 395512.93, 12253.8, 2118464.75],
}

const row = (r: ReturnType<typeof projectWealth>[number]) =>
  [r.cash, r.investments, r.pensions, r.home, r.otherProperty, r.mortgage, r.studentLoans, r.netWorth].map((d) => d.toNumber())

describe('wealth model', () => {
  const legacy = projectWealth({ ...base, formula: 'legacy-late-years' })

  it('starts at the current net worth', () => {
    expect(legacy[0]?.netWorth.toNumber()).toBeCloseTo(257676.88, 1)
  })

  for (const [year, expected] of Object.entries(golden)) {
    it(`matches the workbook in year ${year}`, () => {
      const actual = row(legacy[Number(year)]!)
      // Cached values are rounded to pennies; allow £1 on the large totals.
      actual.forEach((v, i) => expect(Math.abs(v - expected[i]!)).toBeLessThan(i === 7 ? 1.5 : 0.1))
    })
  }

  it('reproduces the workbook years 15-30 with the legacy formula', () => {
    expect(legacy[20]?.netWorth.toNumber()).toBeCloseTo(7197380.88, 0)
    expect(legacy[25]?.netWorth.toNumber()).toBeCloseTo(12474842.79, 0)
    expect(legacy[30]?.netWorth.toNumber()).toBeCloseTo(21297593.92, 0)
    expect(legacy[1]?.realNetWorth.toNumber()).toBeCloseTo(366930.74, 1)
  })

  it('differs from the workbook after year 14 once the uniform formula frees the loan payment (D3)', () => {
    const uniform = projectWealth({ ...base, formula: 'uniform' })
    for (let y = 1; y <= 14; y++) expect(uniform[y]!.netWorth.toNumber()).toBeCloseTo(legacy[y]!.netWorth.toNumber(), 6)
    expect(uniform[20]!.netWorth.toNumber()).toBeGreaterThan(legacy[20]!.netWorth.toNumber())
    expect(uniform[30]!.netWorth.toNumber()).toBeGreaterThan(legacy[30]!.netWorth.toNumber())
  })

  it('removes a sold asset at its sale-month value rather than today value (D4)', () => {
    const sm = projectWealth({ ...base, saleMode: 'sale-month' })
    // The workbook leaves ~£1,446 of growth on the sold land in year 1; sale-month mode leaves none:
    // only the £20,000 Sojourn cabin remains, grown for a year at 3% compounded monthly.
    expect(legacy[1]!.otherProperty.toNumber()).toBeCloseTo(21421.08, 1)
    expect(sm[1]!.otherProperty.toNumber()).toBeCloseTo(20000 * (1 + 0.03 / 12) ** 12, 2)
  })
})

describe('effective tax rate by year', () => {
  const rate = (year: number) => {
    const g = 1.05 ** year
    const r = computeTax(TAX_2025_26, { salary: 137500 * g, bonus: 50000 * g })
    return effectiveRate(r.totalTaxAndNi, 187500 * g).toNumber()
  }

  it('matches the Wealth Growth Model projection (no sacrifice, as the workbook)', () => {
    expect(rate(0)).toBeCloseTo(0.407139, 6)
    expect(rate(5)).toBeCloseTo(0.420747, 6)
    expect(rate(10)).toBeCloseTo(0.431409, 6)
    expect(rate(15)).toBeCloseTo(0.439763, 6)
    expect(rate(20)).toBeCloseTo(0.446308, 6)
  })
})
