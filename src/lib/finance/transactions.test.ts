import { describe, expect, it } from 'vitest'
import { budgetMonths, budgetRows, budgetYearOf, completedMonths, isSetAside, isSpending, loanPaymentTxns, monthlyActuals, monthlyPlan } from './budgetActuals'
import { categorise, ruleMatches, type RuleRow } from './categorise'
import { savingsRate } from './budget'

const rule = (o: Partial<RuleRow>): RuleRow => ({
  id: 'r',
  match_field: 'merchant',
  match_type: 'contains',
  match_value: 'tesco',
  category_id: 'groceries',
  is_transfer: false,
  priority: 100,
  is_suggestion: false,
  ...o,
})
const tx = { description: 'TESCO STORES 3412', merchant: 'Tesco', monzo_category: 'groceries' }

describe('rules', () => {
  it('matches case-insensitively by equals, contains and starts_with', () => {
    expect(ruleMatches(rule({ match_type: 'equals', match_value: 'TESCO' }), tx)).toBe(true)
    expect(ruleMatches(rule({ match_type: 'equals', match_value: 'tes' }), tx)).toBe(false)
    expect(ruleMatches(rule({ match_field: 'description', match_type: 'starts_with', match_value: 'tesco stores' }), tx)).toBe(true)
    expect(ruleMatches(rule({ match_field: 'description', match_value: 'stores 34' }), tx)).toBe(true)
  })

  it('never matches an empty value or an empty field', () => {
    expect(ruleMatches(rule({ match_value: '  ' }), tx)).toBe(false)
    expect(ruleMatches(rule({}), { description: null, merchant: null, monzo_category: null })).toBe(false)
  })

  it('applies the lowest priority number first, keeping list order on ties', () => {
    const rules = [
      rule({ id: 'broad', match_field: 'monzo_category', match_value: 'groceries', category_id: 'other', priority: 200 }),
      rule({ id: 'specific', category_id: 'groceries', priority: 10 }),
    ]
    expect(categorise(tx, rules)).toEqual({ category_id: 'groceries', is_transfer: false, rule_id: 'specific' })
    const tie = [rule({ id: 'first', category_id: 'a' }), rule({ id: 'second', category_id: 'b' })]
    expect(categorise(tx, tie).rule_id).toBe('first')
  })

  it('ignores suggestions and returns uncategorised when nothing matches', () => {
    expect(categorise(tx, [rule({ is_suggestion: true })])).toEqual({ category_id: null, is_transfer: false, rule_id: null })
  })

  it('lets a rule mark a transfer, which carries no category', () => {
    const r = rule({ id: 'pots', match_field: 'description', match_value: 'tesco', is_transfer: true, category_id: null })
    expect(categorise(tx, [r])).toEqual({ category_id: null, is_transfer: true, rule_id: 'pots' })
  })
})

describe('budget year', () => {
  it('runs January to December', () => {
    const m = budgetMonths(2026)
    expect([m[0], m[11], m.length]).toEqual(['2026-01', '2026-12', 12])
    expect(budgetYearOf('2026-01-01')).toBe(2026)
    expect(budgetYearOf('2026-12-31')).toBe(2026)
    expect(completedMonths(2026, '2026-01-15')).toEqual([])
    expect(completedMonths(2026, '2026-03-01')).toEqual(['2026-01', '2026-02'])
    expect(completedMonths(2026, '2028-01-01')).toHaveLength(12)
  })
})

describe('actuals', () => {
  const cats = [
    { id: 'groceries', kind: 'expense' as const },
    { id: 'salary', kind: 'income' as const },
  ]
  const txns = [
    { date: '2026-05-03', amount: -40.5, category_id: 'groceries', is_transfer: false },
    { date: '2026-05-20', amount: -10, category_id: 'groceries', is_transfer: false },
    { date: '2026-05-21', amount: 5, category_id: 'groceries', is_transfer: false }, // refund
    { date: '2026-05-25', amount: 6770.67, category_id: 'salary', is_transfer: false },
    { date: '2026-05-26', amount: -500, category_id: 'groceries', is_transfer: true }, // transfer: ignored
    { date: '2026-05-27', amount: -99, category_id: null, is_transfer: false }, // uncategorised: ignored
    { date: '2026-06-02', amount: -30, category_id: 'groceries', is_transfer: false },
  ]

  it('sums spend as positive and income as positive, netting refunds, ignoring transfers and uncategorised', () => {
    const a = monthlyActuals(txns, cats)
    expect(a.get('groceries')?.get('2026-05')?.toNumber()).toBeCloseTo(45.5, 10)
    expect(a.get('groceries')?.get('2026-06')?.toNumber()).toBe(30)
    expect(a.get('salary')?.get('2026-05')?.toNumber()).toBeCloseTo(6770.67, 10)
  })

  it('lets an override replace a month, and fill months that have no transactions', () => {
    const a = monthlyActuals(txns, cats, [
      { month: '2026-05-01', category_id: 'groceries', amount: 100 },
      { month: '2026-04-01', category_id: 'groceries', amount: 80 },
    ])
    expect(a.get('groceries')?.get('2026-05')?.toNumber()).toBe(100)
    expect(a.get('groceries')?.get('2026-06')?.toNumber()).toBe(30)
    expect(a.get('groceries')?.get('2026-04')?.toNumber()).toBe(80)
  })

  it('builds plan-vs-actual rows over the completed months', () => {
    const a = monthlyActuals(txns, cats)
    const [row] = budgetRows([{ category_id: 'groceries', plan_annual: 6000 }], a, ['2026-05', '2026-06'])
    expect(monthlyPlan(6000).toNumber()).toBe(500)
    expect(row?.ytdPlan.toNumber()).toBe(1000)
    expect(row?.ytdActual.toNumber()).toBeCloseTo(75.5, 10)
    expect(row?.ytdVariance.toNumber()).toBeCloseTo(-924.5, 10)
  })

  it('computes a savings rate from income and spend', () => {
    expect(savingsRate(6770.67, 5000).toNumber()).toBeCloseTo(0.26148, 4)
    expect(savingsRate(0, 100).toNumber()).toBe(0)
  })
})

describe('money set aside', () => {
  it('is not spending, and is netted: paid in less taken out', () => {
    expect([isSpending({ kind: 'expense', group: 'required' }), isSpending({ kind: 'expense', group: 'savings' }), isSetAside({ group: 'capital' })]).toEqual([true, false, true])
    expect([isSpending({ kind: 'expense', group: 'investments' }), isSetAside({ group: 'investments' })]).toEqual([false, true])
    const actuals = monthlyActuals(
      [
        { date: '2026-05-02', amount: -500, category_id: 'inv', is_transfer: false },
        { date: '2026-05-20', amount: 200, category_id: 'inv', is_transfer: false },
      ],
      [{ id: 'inv', kind: 'expense' }],
    )
    expect(actuals.get('inv')!.get('2026-05')!.toNumber()).toBe(300)
  })
})

describe('student loan payments from the ledger', () => {
  it('counts payment lines only, in pounds at the rate for their date, netting reversals', () => {
    const line = (date: string, description: string, principal: number, interest = 0) => ({ date, description, principal, interest, fees: 0 })
    const txns = loanPaymentTxns(
      [
        line('2026-05-26', 'Payment Received via ACH - Thank You!', -700, -300),
        line('2026-05-27', 'Interest Accrual', 0, 9),
        line('2026-05-28', 'Disbursement', 40000),
        line('2026-06-26', 'Payment Received via ACH - Thank You!', -100),
        line('2026-06-27', 'Reversal: Payment Received', 100),
      ],
      'loan',
      (d) => (d < '2026-06-01' ? 0.8 : 0.5),
    )
    const actuals = monthlyActuals(txns, [{ id: 'loan', kind: 'expense' }]).get('loan')!
    expect([actuals.get('2026-05')!.toNumber(), actuals.get('2026-06')!.toNumber()]).toEqual([800, 0])
  })
})
