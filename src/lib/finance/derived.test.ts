import { describe, expect, it } from 'vitest'
import { apiOnlyBalances, valuePlannedSales, withLedgerBalances } from './derived'

describe('figures derived from their single source', () => {
  it('takes a loan account balance from the ledger of all its loans, over any typed balance', () => {
    const r = withLedgerBalances(
      [
        { account_id: 'hope', as_of_date: '2026-11-28', native_value: 999 },
        { account_id: 'cash', as_of_date: '2026-11-01', native_value: 5 },
      ],
      [
        { id: 'l1', account_id: 'hope', opening_balance: 0, open_date: '2022-01-01' },
        { id: 'l2', account_id: 'hope', opening_balance: 10, open_date: '2021-01-01' },
      ],
      [
        { loan_id: 'l1', date: '2026-10-26', principal: 100, interest: 5, fees: 1 },
        { loan_id: 'l2', date: '2026-09-01', principal: -4, interest: 0, fees: 0 },
      ],
    )
    expect(r.snapshots.find((s) => s.account_id === 'hope')).toEqual({ account_id: 'hope', as_of_date: '2026-10-26', native_value: 112 })
    expect(r.snapshots).toHaveLength(2)
    expect([...r.fromLedger]).toEqual(['hope'])
  })
  it('keeps the typed balance while a loan has no ledger', () => {
    const typed = [{ account_id: 'hope', as_of_date: '2026-11-28', native_value: 999 }]
    expect(withLedgerBalances(typed, [{ id: 'l1', account_id: 'hope', opening_balance: 0, open_date: '2022-01-01' }], []).snapshots).toEqual(typed)
  })
  it('ignores anything but API balances for a Trading 212 account', () => {
    const rows = [
      { account_id: 'isa', as_of_date: '2026-11-28', native_value: 1, source: 'workbook_import' },
      { account_id: 'isa', as_of_date: '2026-11-01', native_value: 2, source: 'trading212' },
      { account_id: 'cash', as_of_date: '2026-11-28', native_value: 3, source: 'manual' },
    ]
    expect(apiOnlyBalances(rows, [{ id: 'isa', source: 'trading212' }, { id: 'cash', source: 'manual' }]).map((r) => r.native_value)).toEqual([2, 3])
  })

  it('does the same for Monzo accounts, including placeholders with only typed balances', () => {
    const rows = [
      { account_id: 'joint', as_of_date: '2026-11-28', native_value: 9000, source: 'workbook_import' },
      { account_id: 'live', as_of_date: '2026-11-29', native_value: 7, source: 'monzo' },
      { account_id: 'live', as_of_date: '2026-11-30', native_value: 8, source: 'manual' },
    ]
    expect(apiOnlyBalances(rows, [{ id: 'joint', source: 'monzo' }, { id: 'live', source: 'monzo' }]).map((r) => r.native_value)).toEqual([7])
  })

  it('values a planned sale from its account, and leaves unplanned ones at nothing', () => {
    const r = valuePlannedSales(
      [
        { account_id: 'land', proceeds: 1 },
        { account_id: 'cabin', proceeds: 0 },
        { account_id: null, proceeds: 300 },
      ],
      new Map([
        ['land', 26000],
        ['cabin', 20000],
      ]),
    )
    expect(r.map((s) => [s.planned, s.proceeds])).toEqual([
      [true, 26000],
      [false, 0],
      [true, 300],
    ])
  })
})
