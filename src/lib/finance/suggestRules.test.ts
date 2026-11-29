import { describe, expect, it } from 'vitest'
import { categorise, type RuleRow } from './categorise'
import { payeeKey, standardRuleRows, suggestRules, type HistoryTxn } from './suggestRules'

const categories = ['Groceries', 'Dining Out/Takeaway', 'Uber/Taxi', 'Petrol', 'Shopping', 'Family Support', 'Interest & Dividends'].map((name) => ({
  id: name,
  name,
  kind: name.startsWith('Interest') ? ('income' as const) : ('expense' as const),
}))
const txn = (description: string, amount = -10, extra: Partial<HistoryTxn> = {}): HistoryTxn => ({ description, amount, merchant: null, monzo_category: null, category_id: null, is_transfer: false, ...extra })

describe('rule suggestions', () => {
  it('reduces a description to the stable payee text, which stays part of the original', () => {
    expect(payeeKey('TESCO STORES 3297     LONDON      GBR')).toBe('tesco stores')
    expect(payeeKey('TFL TRAVEL CH 12NOV')).toBe('tfl travel ch')
    expect(payeeKey('pot_0000AbC123')).toBe('pot_')
    expect(payeeKey('NETFLIX.COM')).toBe('netflix.com')
  })
  it('groups by payee and proposes from earlier choices, then known payees, then the Monzo category', () => {
    const r = suggestRules(
      [
        txn('TESCO STORES 3297'),
        txn('TESCO STORES 1120', -5),
        txn('UBER *EATS HELP', -20),
        txn('UBER TRIP', -12),
        txn('CORNER CAFE', -3, { monzo_category: 'eating_out' }),
        txn('JANE DOE', -100),
        txn('JANE DOE', -100, { category_id: 'Family Support' }),
        txn('pot_000123', -50),
        txn('SOMEONE NEW', -1),
      ],
      categories,
      [],
    )
    expect(r.map((s) => [s.match, s.count, s.target, s.reason])).toEqual([
      ['tesco stores', 2, 'Groceries', 'known payee'],
      ['corner cafe', 1, 'Dining Out/Takeaway', 'Monzo category'],
      ['jane doe', 1, 'Family Support', 'your earlier choices'],
      ['pot_', 1, 'transfer', 'known payee'],
      ['someone new', 1, '', 'no match'],
      ['uber *eats help', 1, 'Dining Out/Takeaway', 'known payee'],
      ['uber trip', 1, 'Uber/Taxi', 'known payee'],
    ])
    expect(r[0]!.total).toBe(-15)
  })
  it('does not file money coming in as spending, and skips payees a rule already covers', () => {
    expect(suggestRules([txn('AMAZON REFUND', 12)], categories, [])[0]!.target).toBe('')
    const rule: RuleRow = { id: 'r', match_field: 'description', match_type: 'contains', match_value: 'tesco', category_id: 'Groceries', is_transfer: false, priority: 1, is_suggestion: false }
    expect(suggestRules([txn('TESCO STORES 1')], categories, [rule])).toEqual([])
  })
  it('does not find a short payee inside another word', () => {
    const subs = [...categories, { id: 'Subscriptions', name: 'Subscriptions', kind: 'expense' as const }, { id: 'Transport', name: 'Transport', kind: 'expense' as const }]
    expect(suggestRules([txn('NETFLIX.COM')], subs, [])[0]!.target).toBe('Subscriptions')
    const rules = standardRuleRows(subs, []).map((r, i) => ({ ...r, id: String(i) }))
    expect(categorise({ description: 'NETFLIX.COM', merchant: null, monzo_category: null }, rules).category_id).toBe('Subscriptions')
    expect(categorise({ description: 'TFL TRAVEL CH', merchant: null, monzo_category: null }, rules).category_id).toBe('Transport')
  })

  it('builds standard rules in match order, skipping categories that do not exist and rules already there', () => {
    const rows = standardRuleRows(categories, [{ match_value: 'Tesco' }])
    expect(rows.some((r) => r.match_value === 'tesco')).toBe(false)
    expect(rows.some((r) => r.match_value === 'netflix')).toBe(false) // no Subscriptions category here
    const rules = rows.map((r, i) => ({ ...r, id: String(i) }))
    expect(categorise({ description: 'UBER EATS LONDON', merchant: null, monzo_category: null }, rules).category_id).toBe('Dining Out/Takeaway')
    expect(categorise({ description: 'TESCO PETROL 99', merchant: null, monzo_category: null }, rules).category_id).toBe('Petrol')
  })
})
