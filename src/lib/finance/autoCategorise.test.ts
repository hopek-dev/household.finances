import { describe, expect, it } from 'vitest'
import { autoCategorise } from './autoCategorise'
import type { RuleRow } from './categorise'

let n = 0
const txn = (description: string, category_id: string | null, more: { amount?: number; merchant_name?: string; is_transfer?: boolean } = {}) => ({
  id: `t${++n}`,
  description,
  merchant: null,
  monzo_category: null,
  merchant_name: more.merchant_name ?? null,
  amount: more.amount ?? -10,
  category_id,
  is_transfer: more.is_transfer ?? false,
})

describe('auto-categorise', () => {
  it('copies the earlier choice for the same payee, whatever the branch number', () => {
    const open = txn('CORNER SHOP 991  LEEDS', null)
    const { groups, left } = autoCategorise([txn('CORNER SHOP 12  LONDON', 'food'), open], [])
    expect(groups).toMatchObject([{ category_id: 'food', ids: [open.id], reason: '1 of 1 earlier' }])
    expect(left).toBe(0)
  })

  it('leaves mixed history and unknown payees alone', () => {
    const history = [txn('MARKET STALL', 'food'), txn('MARKET STALL', 'gifts')]
    expect(autoCategorise([...history, txn('MARKET STALL', null), txn('NEW PLACE', null)], [])).toMatchObject({ groups: [], left: 2 })
  })

  it('follows a clear majority', () => {
    const history = [1, 2, 3, 4].map(() => txn('MARKET STALL', 'food')).concat(txn('MARKET STALL', 'gifts'))
    expect(autoCategorise([...history, txn('MARKET STALL', null)], []).groups).toMatchObject([{ category_id: 'food', reason: '4 of 5 earlier' }])
  })

  it('does not treat money in like money out', () => {
    expect(autoCategorise([txn('CLOTHES CO', 'shopping'), txn('CLOTHES CO', null, { amount: 25 })], []).left).toBe(1)
  })

  it('puts a saved rule ahead of history, and ignores unapproved suggestions', () => {
    const rule: RuleRow = { id: 'r', match_field: 'description', match_type: 'contains', match_value: 'stall', category_id: 'gifts', is_transfer: false, priority: 1, is_suggestion: false }
    const txns = [txn('MARKET STALL', 'food'), txn('MARKET STALL', null)]
    expect(autoCategorise(txns, [rule]).groups).toMatchObject([{ category_id: 'gifts', reason: 'saved rule' }])
    expect(autoCategorise(txns, [{ ...rule, is_suggestion: true }]).groups).toMatchObject([{ category_id: 'food' }])
  })

  it('recognises a statement line from the shop name another source gave', () => {
    const history = [txn('CARD PURCHASE 0001', 'food', { merchant_name: 'Green Grocer' })]
    expect(autoCategorise([...history, txn('GREEN GROCER HIGH STREET', null)], []).groups).toMatchObject([{ category_id: 'food' }])
  })

  it('copies transfers', () => {
    const history = [txn('MY SAVINGS', null, { is_transfer: true })]
    expect(autoCategorise([...history, txn('MY SAVINGS', null)], []).groups).toMatchObject([{ is_transfer: true, category_id: null }])
  })
})
