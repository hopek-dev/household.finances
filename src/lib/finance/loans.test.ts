import { describe, expect, it } from 'vitest'
import { convertStream, forwardRate, type ZeroRate } from './fxCurve'
import { amortiseHopeLoan, amortiseVanessaLoan, payoffScenarios } from './loans'
import { savingsPlan } from './budget'
import workbookColumnF from './__fixtures__/workbook-hope-closing-column.json'

// Student Loan Analysis cached values (workbook-logic.md section 3.7).
const usd = 0.7416
const hopeInput = {
  loan1: 64936.19 * usd,
  loan2: 66708.86 * usd,
  annualRate: 0.048821722629055715,
  monthlyPayment: 1500,
  annualLump: 10000,
}

describe('Hope loan', () => {
  const r = amortiseHopeLoan(hopeInput)

  it('splits the balance into the two loans', () => {
    expect(hopeInput.loan1).toBeCloseTo(48156.68, 2)
    expect(hopeInput.loan2).toBeCloseTo(49471.29, 2)
  })

  it('matches totals and payoff month', () => {
    expect(r.monthsToPayoff).toBe(48)
    expect(r.totalInterest.toNumber()).toBeCloseTo(10405.238, 3)
    expect(r.loan1Interest.toNumber()).toBeCloseTo(5132.563, 3)
    expect(r.loan2Interest.toNumber()).toBeCloseTo(5272.675, 3)
    expect(r.totalPrincipal.toNumber()).toBeCloseTo(97627.969, 3)
    expect(r.totalPaid.toNumber()).toBeCloseTo(108033.207, 3)
  })

  it('matches year-end balances', () => {
    const y = r.yearEndBalances.map((b) => b.toNumber())
    expect(y[0]).toBeCloseTo(97627.97, 2)
    expect(y[1]).toBeCloseTo(74050.99, 2)
    expect(y[2]).toBeCloseTo(49297.49, 2)
    expect(y[3]).toBeCloseTo(23308.77, 2)
    expect(y[4]).toBe(0)
    expect(y[5]).toBe(0)
  })

  it('routes asset-sale proceeds to loan 1 in the Debt Paydown scenario', () => {
    const withSale = amortiseHopeLoan({
      ...hopeInput,
      sales: [{ month: 6, proceeds: 26721.6, toLoan: true }],
      paymentAfterSales: { loan1: 500, loan2: 1000 },
    })
    expect(withSale.totalInterest.toNumber()).toBeLessThan(r.totalInterest.toNumber())
    expect(withSale.totalPrincipal.toNumber()).toBeCloseTo(97627.969, 3)
  })
})

describe('Vanessa loan', () => {
  const hope = amortiseHopeLoan({ ...hopeInput, months: 240 })

  it("follows the workbook's old rule (pay once Hope is cleared) when given Hope's balances instead of a start month", () => {
    const v = amortiseVanessaLoan({ balance: 14300, annualRate: 0.05, monthlyPayment: 170, hopeClosing: hope.months.map((m) => m.closing) })
    const y = v.yearEndBalances.map((b) => b.toNumber())
    expect(y[4]).toBeCloseTo(17288.8, 2) // grows until Hope is cleared at month 48
    expect(v.months[47]?.principal.toNumber()).toBeGreaterThan(0)
    expect(v.months[46]?.principal.toNumber()).toBeLessThan(0)
    expect(y[20]).toBe(0) // no gaps in payment, so cleared well inside 20 years
  })

  // (Legacy rule, kept only to pin the cached figures.) The workbook's Vanessa rule reads column F, which rows 120-193 also use for Hope's FX-aware
  // view (including a text header, which Excel treats as greater than 0), so Vanessa's payments pause in months 103-151 (workbook-logic.md D13). Pin the cached values.
  const v = amortiseVanessaLoan({ balance: 14300, annualRate: 0.05, monthlyPayment: 170, hopeClosing: workbookColumnF, months: 240 })

  it('matches the workbook totals when fed the workbook column', () => {
    expect(v.totalInterest.toNumber()).toBeCloseTo(12090.84, 2)
    expect(v.totalPrincipal.toNumber()).toBeCloseTo(12389.16, 2)
    expect(v.totalPaid.toNumber()).toBeCloseTo(24480, 2)
    expect(v.monthsPaying).toBe(144)
  })

  it('capitalises interest until Hope is cleared', () => {
    const y = v.yearEndBalances.map((b) => b.toNumber())
    expect(y[0]).toBe(14300)
    expect(y[1]).toBeCloseTo(15031.62, 2)
    expect(y[2]).toBeCloseTo(15800.66, 2)
    expect(y[3]).toBeCloseTo(16609.05, 2)
    expect(y[4]).toBeCloseTo(17288.8, 2)
    expect(y[5]).toBeCloseTo(16085.93, 2)
    expect(y[20]).toBeCloseTo(1910.84, 2)
  })
})

describe('what-if inputs', () => {
  const base = amortiseHopeLoan(hopeInput)

  it('leaves the schedule unchanged when there are no extras or steps', () => {
    const same = amortiseHopeLoan({ ...hopeInput, extraPayments: [], paymentSteps: [] })
    expect(same.totalInterest.toNumber()).toBeCloseTo(base.totalInterest.toNumber(), 10)
    expect(same.monthsToPayoff).toBe(48)
  })

  it('a one-off payment saves interest and time, and still repays exactly the balance', () => {
    const r = amortiseHopeLoan({ ...hopeInput, extraPayments: [{ month: 13, amount: 10000 }] }) // 13 = Jun 2027 for a June start
    expect(r.totalInterest.toNumber()).toBeLessThan(base.totalInterest.toNumber() - 100)
    expect(r.monthsToPayoff).toBeLessThanOrEqual(base.monthsToPayoff)
    expect(r.totalPrincipal.toNumber()).toBeCloseTo(97627.969, 3)
    expect(r.months[11]!.closing.toNumber()).toBeCloseTo(base.months[11]!.closing.toNumber(), 6) // nothing changes before the payment
    expect(r.months[12]!.closing.toNumber()).toBeLessThan(base.months[12]!.closing.toNumber() - 9000)
  })

  it('a bigger or earlier one-off saves more', () => {
    const at = (month: number, amount: number) => amortiseHopeLoan({ ...hopeInput, extraPayments: [{ month, amount }] }).totalInterest.toNumber()
    expect(at(13, 20000)).toBeLessThan(at(13, 10000))
    expect(at(2, 10000)).toBeLessThan(at(13, 10000))
  })

  it('can direct a payment to one loan', () => {
    const l1 = amortiseHopeLoan({ ...hopeInput, extraPayments: [{ month: 6, amount: 5000, allocation: 'loan1' }] })
    expect(l1.months[5]!.loan1Closing.toNumber()).toBeLessThan(base.months[5]!.loan1Closing.toNumber() - 4000)
    expect(l1.months[5]!.loan2Closing.toNumber()).toBeCloseTo(base.months[5]!.loan2Closing.toNumber(), 6)
    const l2 = amortiseHopeLoan({ ...hopeInput, extraPayments: [{ month: 6, amount: 5000, allocation: 'loan2' }] })
    expect(l2.months[5]!.loan1Closing.toNumber()).toBeCloseTo(base.months[5]!.loan1Closing.toNumber(), 6)
  })

  it('a payment larger than the balance clears the loan without going negative', () => {
    const r = amortiseHopeLoan({ ...hopeInput, extraPayments: [{ month: 3, amount: 500000 }] })
    expect(r.monthsToPayoff).toBe(3)
    expect(r.months.every((m) => m.closing.gte(0))).toBe(true)
    expect(r.totalPrincipal.toNumber()).toBeCloseTo(97627.969, 3)
  })

  it('a change to the monthly payment applies from its month only', () => {
    const r = amortiseHopeLoan({ ...hopeInput, paymentSteps: [{ fromMonth: 7, monthly: 2500 }] })
    expect(r.months[5]!.closing.toNumber()).toBeCloseTo(base.months[5]!.closing.toNumber(), 6)
    expect(r.monthsToPayoff).toBeLessThan(base.monthsToPayoff)
    const lower = amortiseHopeLoan({ ...hopeInput, paymentSteps: [{ fromMonth: 1, monthly: 1000 }] })
    expect(lower.monthsToPayoff).toBeGreaterThan(base.monthsToPayoff)
  })
})

describe('lump timing', () => {
  it('moves the lump when the schedule starts in another month, keeping totals sensible', () => {
    const june = amortiseHopeLoan({ ...hopeInput }) // first May is month 12
    const december = amortiseHopeLoan({ ...hopeInput, firstLumpMonth: 6 }) // schedule starts in December: first May is month 6
    expect(december.months[5]!.principal.toNumber()).toBeGreaterThan(10000)
    expect(june.months[5]!.principal.toNumber()).toBeLessThan(2000)
    expect(december.monthsToPayoff).toBeLessThan(june.monthsToPayoff)
    expect(december.totalPrincipal.toNumber()).toBeCloseTo(june.totalPrincipal.toNumber(), 3)
  })

  it('discounts scenario lumps from the chosen first month', () => {
    const base = { balance: 97627.96907999965, annualRate: 0.048821722629055715, targetMonths: 24, currentMonthly: 1500, currentLump: 10000 }
    const early = payoffScenarios({ ...base, firstLumpMonth: 6 })
    const std = payoffScenarios({ ...base })
    // Earlier lumps are discounted less, so each can be smaller for the same balance.
    expect(early.c.lump.toNumber()).toBeLessThan(std.c.lump.toNumber())
    expect(early.d.monthly.toNumber()).toBeLessThan(std.d.monthly.toNumber())
  })
})

describe("Vanessa's loan with a chosen start month", () => {
  const input = { balance: 14300, annualRate: 0.05, monthlyPayment: 170 }

  it('only accrues interest until the start, then repays from that month', () => {
    const v = amortiseVanessaLoan({ ...input, startMonth: 7 })
    for (let i = 0; i < 6; i++) expect(v.months[i]!.principal.toNumber()).toBeLessThan(0) // interest added to the balance
    expect(v.months[5]!.closing.toNumber()).toBeCloseTo(14300 * (1 + 0.05 / 12) ** 6, 6)
    expect(v.months[6]!.principal.toNumber()).toBeGreaterThan(0)
    expect(v.months[7]!.closing.toNumber()).toBeLessThan(v.months[6]!.closing.toNumber())
  })

  it('never pays when no start is decided', () => {
    const v = amortiseVanessaLoan({ ...input, startMonth: null })
    expect(v.monthsPaying).toBe(0)
    expect(v.months[239]!.closing.toNumber()).toBeCloseTo(14300 * (1 + 0.05 / 12) ** 240, 4)
  })

  it('starting in month 1 is a plain repayment loan that clears in the expected time', () => {
    const v = amortiseVanessaLoan({ ...input, startMonth: 1 })
    const r = 0.05 / 12
    const expected = Math.ceil(-Math.log(1 - (r * 14300) / 170) / Math.log(1 + r)) // standard annuity term: 104 months
    expect(v.months.findIndex((m) => m.closing.isZero()) + 1).toBe(expected)
    expect(v.totalPrincipal.toNumber()).toBeCloseTo(14300, 6) // everything borrowed is repaid, interest paid separately
  })

  it('a start month takes precedence over the workbook rule', () => {
    const v = amortiseVanessaLoan({ ...input, startMonth: null, hopeClosing: [0, 0, 0] })
    expect(v.monthsPaying).toBe(0)
  })
})

describe('payoff scenarios', () => {
  const s = payoffScenarios({
    balance: 97627.96907999965,
    annualRate: 0.048821722629055715,
    targetMonths: 24,
    currentMonthly: 1500,
    currentLump: 10000,
  })

  it('matches the scenario table', () => {
    expect(s.a.monthly.toNumber()).toBeCloseTo(4277.9249, 4)
    expect(s.a.totalInterest.toNumber()).toBeCloseTo(5042.2276, 4)
    expect(s.b.monthly.toNumber()).toBeCloseTo(3870.4998, 4)
    expect(s.c.lump.toNumber()).toBeCloseTo(34091.2344, 4)
    expect(s.d.monthly.toNumber()).toBeCloseTo(3463.0747, 4)
    expect(s.e.monthly.toNumber()).toBeCloseTo(3055.6496, 4)
    expect(s.c.totalInterest.toNumber()).toBeCloseTo(6554.4998, 4)
    expect(s.a.totalPaid.toNumber()).toBeCloseTo(102670.1967, 4)
  })

  it('computes the extra cash needed', () => {
    expect(s.extraCash.currentOutlay.toNumber()).toBe(28000)
    expect(s.extraCash.requiredOutlay.toNumber()).toBeCloseTo(51335.0983, 4)
    expect(s.extraCash.extraPerYear.toNumber()).toBeCloseTo(23335.0983, 4)
    expect(s.extraCash.extraPerMonth.toNumber()).toBeCloseTo(1944.5915, 4)
  })
})

describe('GBPUSD curve', () => {
  const curve: ZeroRate[] = [
    { tenor: 0.25, gbp: 0.041, usd: 0.0414 },
    { tenor: 0.5, gbp: 0.0405, usd: 0.0395 },
    { tenor: 1, gbp: 0.04, usd: 0.038 },
    { tenor: 2, gbp: 0.041, usd: 0.035 },
    { tenor: 3, gbp: 0.0415, usd: 0.0338 },
    { tenor: 5, gbp: 0.0425, usd: 0.0336 },
    { tenor: 10, gbp: 0.0435, usd: 0.0365 },
  ]
  const r = convertStream({ spot: 1.35, curve, direction: 'GBP_TO_USD', amountPerMonth: 1000, firstMonth: 1, lastMonth: 60 })

  it('matches the summary', () => {
    expect(r.totalPaid.toNumber()).toBe(60000)
    expect(r.totalReceived.toNumber()).toBeCloseTo(79517.5036, 3)
    expect(r.averageEffectiveRate.toNumber()).toBeCloseTo(1.325292, 6)
    expect(r.receivedAtSpot.toNumber()).toBe(81000)
    expect(r.differenceVsSpot.toNumber()).toBeCloseTo(-1482.496, 2)
    expect(r.differencePctVsSpot.toNumber()).toBeCloseTo(-0.018302, 5)
    expect(forwardRate(1.35, curve, 60).toNumber()).toBeCloseTo(1.291242, 6)
  })

  it('inverts the effective rate for USD to GBP', () => {
    const back = convertStream({ spot: 1.35, curve, direction: 'USD_TO_GBP', amountPerMonth: 1000, firstMonth: 1, lastMonth: 60 })
    expect(back.averageEffectiveRate.toNumber()).toBeGreaterThan(0)
    expect(back.totalReceived.toNumber()).toBeGreaterThan(back.receivedAtSpot.toNumber() - 1)
  })
})

describe('savings plan', () => {
  it('matches leftover cash', () => {
    const net = [160.67, 16418.8, 672.3, 883.01, 1500.83, 974.03, 974.03, 974.03, 974.03, 974.03, 974.03, 974.03]
    const planned = [0, 10000, 1000, 800, 1500.83, 974.03, 974.03, 974.03, 974.03, 974.03, 974.03, 974.03]
    const plan = savingsPlan(net, planned, 0.02)
    expect(plan[1]?.cumulativeCash.toNumber()).toBeCloseTo(6579.7378, 4)
    expect(plan[11]?.cumulativeCash.toNumber()).toBeCloseTo(6441.7011, 3)
    expect(plan.reduce((a, m) => a + m.plannedInvestment.toNumber(), 0)).toBeCloseTo(20119.04, 2)
  })
})
