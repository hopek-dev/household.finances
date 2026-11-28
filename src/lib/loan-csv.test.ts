import { describe, expect, it } from 'vitest'
import { parseAmount, parseCsv, parseDate, parseLoanCsv } from './loan-csv'

const loans = [
  { id: 'L1', name: 'UAS Loan 1' },
  { id: 'L2', name: 'UAS Loan 2' },
]

describe('parseCsv', () => {
  it('handles quotes, commas in cells, CRLF, a BOM and blank lines', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n1,2\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['1', '2'],
    ])
  })
})

describe('parseDate / parseAmount', () => {
  it('reads ISO and UK dates and rejects ambiguity and nonsense', () => {
    expect(parseDate('2026-09-30')).toBe('2026-09-30')
    expect(parseDate('30/09/2026')).toBe('2026-09-30')
    expect(parseDate('5/1/2026')).toBe('2026-01-05') // day first
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseDate('09-30-2026')).toBeNull()
    expect(parseDate('')).toBeNull()
  })
  it('reads currency formats and rejects text', () => {
    expect(parseAmount('1,234.50')).toBe(1234.5)
    expect(parseAmount('$1,234.50')).toBe(1234.5)
    expect(parseAmount('(12.30)')).toBe(-12.3)
    expect(parseAmount('-0.5')).toBe(-0.5)
    expect(parseAmount('')).toBe(0)
    expect(parseAmount('abc')).toBeNull()
  })
})

describe('parseLoanCsv', () => {
  const csv = [
    'Date,LoanID,Description,Principal,Interest,Fees,Total',
    '2026-09-30,Loan 1,Interest Accrual,0,251.5,0,251.5',
    '30/09/2026,UAS Loan 2,Payment Received via ACH - Thank You!,"-1,000.00",0,0,"-1,000.00"',
  ].join('\n')

  it('maps the workbook layout onto loans and signs repayments', () => {
    const r = parseLoanCsv(csv, loans)
    expect(r.errors).toEqual([])
    expect(r.rows).toEqual([
      { loan_id: 'L1', date: '2026-09-30', description: 'Interest Accrual', principal: 0, interest: 251.5, fees: 0 },
      { loan_id: 'L2', date: '2026-09-30', description: 'Payment Received via ACH - Thank You!', principal: -1000, interest: 0, fees: 0 },
    ])
  })

  it('reports each bad line with its number and keeps the good ones', () => {
    const bad = csv + '\nnot-a-date,Loan 9,,x,0,0,0\n2026-10-01,Loan 1,Interest Accrual,0,10,0,99'
    const r = parseLoanCsv(bad, loans)
    expect(r.rows).toHaveLength(2)
    expect(r.errors).toHaveLength(2)
    expect(r.errors[0]).toMatch(/^Line 4: date "not-a-date".*loan "Loan 9"/)
    expect(r.errors[1]).toMatch(/^Line 5: total 99 does not equal/)
  })

  it('does not guess when headers are missing', () => {
    const r = parseLoanCsv('When,What\n2026-01-01,x', loans)
    expect(r.rows).toEqual([])
    expect(r.errors[0]).toMatch(/Missing column/)
  })

  it('treats a missing Fees column as zero', () => {
    const r = parseLoanCsv('Date,LoanID,Description,Principal,Interest\n2026-01-01,Loan 1,Disbursement,500,0', loans)
    expect(r.errors).toEqual([])
    expect(r.rows[0]).toMatchObject({ principal: 500, fees: 0 })
  })
})
