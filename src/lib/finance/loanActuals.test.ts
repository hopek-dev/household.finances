import { describe, expect, it } from 'vitest'
import { averageImpliedApr, blendedLoanRate, loanBalance, rollForwardLoan, type LoanTxn } from './loanActuals'

// Synthetic ledger (the real 485-row table is imported in phase 6): a 12,000 loan at 6%.
const txn = (date: string, description: string, principal: number, interest = 0, fees = 0): LoanTxn => ({
  date,
  loanId: 'Loan 1',
  description,
  principal,
  interest,
  fees,
})
const txns: LoanTxn[] = [
  txn('2025-01-15', 'Disbursement', 12000),
  txn('2025-02-28', 'Interest Accrual', 0, 60),
  txn('2025-03-31', 'Interest Accrual', 0, 60.3),
  txn('2025-03-31', 'Reversal: Interest Accrual', 0, -0.3),
  txn('2025-04-10', 'Repayment', -500, 0, 5),
  txn('2025-04-30', 'Interest Accrual', 0, 57.5),
]

describe('loan actuals', () => {
  it('rolls balances forward month by month', () => {
    const m = rollForwardLoan(txns, 'Loan 1', '2025-01-15', '2025-04-30')
    expect(m.map((x) => x.monthEnd)).toEqual(['2025-01-31', '2025-02-28', '2025-03-31', '2025-04-30'])
    expect(m[0]?.closing.toNumber()).toBe(12000)
    expect(m[1]?.closing.toNumber()).toBe(12060)
    expect(m[3]?.opening.toNumber()).toBeCloseTo(12120, 6)
    expect(m[3]?.closing.toNumber()).toBeCloseTo(11682.5, 6)
    expect(loanBalance(txns, 'Loan 1').toNumber()).toBeCloseTo(11682.5, 6)
  })

  it('nets reversals into the accrual and annualises it', () => {
    const m = rollForwardLoan(txns, 'Loan 1', '2025-01-15', '2025-04-30')
    expect(m[0]?.impliedApr).toBeNull() // opening is 0
    expect(m[1]?.impliedApr?.toNumber()).toBeCloseTo((60 / 12000) * 12, 10)
    expect(m[2]?.accrual.toNumber()).toBeCloseTo(60, 10)
  })

  it('averages the APRs inside the 12-month window, month ends on or after EDATE(asOf, -12)', () => {
    const m = rollForwardLoan(txns, 'Loan 1', '2025-01-15', '2025-04-30')
    const avg = averageImpliedApr(m, '2025-04-30')
    expect(avg?.toNumber()).toBeCloseTo(((60 / 12000) * 12 + (60 / 12060) * 12 + (57.5 / 12120) * 12) / 3, 10)
    expect(averageImpliedApr([], '2025-04-30')).toBeNull()
  })

  it('weights loan rates by balance and skips loans with no rate (D6)', () => {
    expect(blendedLoanRate([{ apr: 0.05, balance: 100 }, { apr: 0.07, balance: 300 }])?.toNumber()).toBeCloseTo(0.065, 12)
    expect(blendedLoanRate([{ apr: 0.05, balance: 100 }, { apr: null, balance: 300 }])?.toNumber()).toBeCloseTo(0.05, 12)
    expect(blendedLoanRate([{ apr: null, balance: 100 }])).toBeNull()
  })
})
