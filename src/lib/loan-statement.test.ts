import { describe, expect, it } from 'vitest'
import { applyLoanMapping, loanLabel, loanLineKey, matchLoan, storedKey, suggestLoanMapping, summariseLoanLines, withOccurrence } from './loan-statement'
import { readStatement } from './statement-csv'

const loans = [
  { id: 'L1', name: 'UAS Loan 1' },
  { id: 'L2', name: 'UAS Loan 2' },
]

// The workbook's Loan Transactions layout.
const workbookCsv = [
  'Date,LoanID,Description,Principal,Interest,Fees,Total',
  '2026-09-30,Loan 1,Interest Accrual,0,251.50,0,251.50',
  '2026-09-30,Loan 2,Payment Received via ACH - Thank You!,-900.00,-100.00,0,-1000.00',
  '2026-10-01,Loan 1,Disbursement,5000,0,0,5000',
].join('\n')

// A different-looking export for one loan: UK dates, repayments shown as positive numbers, a note above the headings.
const rawCsv = [
  'Loan statement',
  'Transaction Date,Transaction,Principal Amount,Interest Amount,Fee Amount,Balance',
  '30/09/2026,Interest Accrual,0.00,251.50,0.00,"64,936.19"',
  '15/10/2026,Payment Received,900.00,100.00,0.00,"64,036.19"',
  '15/10/2026,Statement note,0.00,0.00,0.00,',
].join('\n')

describe('mapping suggestion', () => {
  it('recognises the workbook layout', () => {
    const m = suggestLoanMapping(readStatement(workbookCsv))
    expect(m).toMatchObject({ date: 'Date', dateFormat: 'iso', description: 'Description', principal: 'Principal', interest: 'Interest', fees: 'Fees', loan: 'LoanID', total: 'Total' })
  })
  it('recognises other headings', () => {
    const m = suggestLoanMapping(readStatement(rawCsv, 2), 2)
    expect(m).toMatchObject({ headerRow: 2, date: 'Transaction Date', dateFormat: 'dmy', description: 'Transaction', principal: 'Principal Amount', interest: 'Interest Amount', fees: 'Fee Amount', balance: 'Balance' })
    expect(m.loan).toBeUndefined()
  })
})

describe('applyLoanMapping', () => {
  it('reads the workbook layout and picks the loan from its column', () => {
    const read = readStatement(workbookCsv)
    const r = applyLoanMapping(read, suggestLoanMapping(read), loans, null)
    expect(r.errors).toEqual([])
    expect(r.rows.map((x) => [x.loan_id, x.principal, x.interest])).toEqual([
      ['L1', 0, 251.5],
      ['L2', -900, -100],
      ['L1', 5000, 0],
    ])
  })

  it('uses the loan chosen for the file when there is no loan column, negates repayments by description, and ignores zero lines', () => {
    const read = readStatement(rawCsv, 2)
    const m = { ...suggestLoanMapping(read, 2), negateWhen: 'payment, reversal' }
    const r = applyLoanMapping(read, m, loans, 'L1')
    expect(r.errors).toEqual([])
    expect(r.ignored).toBe(1)
    expect(r.rows.map((x) => [x.date, x.principal, x.interest, x.balance])).toEqual([
      ['2026-09-30', 0, 251.5, 64936.19],
      ['2026-10-15', -900, -100, 64036.19],
    ])
  })

  it('can flip a whole column and keeps zero as zero', () => {
    const read = readStatement(workbookCsv)
    const m: Partial<ReturnType<typeof suggestLoanMapping>> = { ...suggestLoanMapping(read), flip: { principal: true, interest: false, fees: false } }
    delete m.total // flipping one column on its own would (rightly) fail the total check
    const r = applyLoanMapping(read, m as ReturnType<typeof suggestLoanMapping>, loans, null)
    expect(r.rows.map((x) => x.principal)).toEqual([0, 900, -5000])
    expect(Object.is(r.rows[0]!.principal, 0)).toBe(true)
  })

  it('asks for a loan when neither a column nor a file choice supplies one', () => {
    const read = readStatement(rawCsv, 2)
    const r = applyLoanMapping(read, suggestLoanMapping(read, 2), loans, null)
    expect(r.rows).toEqual([])
    expect(r.errors[0]).toMatch(/choose which loan/)
  })

  it('checks the total column, including a flipped file', () => {
    const read = readStatement(workbookCsv)
    const m = { ...suggestLoanMapping(read), flip: { principal: true, interest: true, fees: true } }
    expect(applyLoanMapping(read, m, loans, null).errors).toEqual([])
  })

  it('reports bad lines by number and keeps the good ones', () => {
    const csv = workbookCsv + '\nnot-a-date,Loan 9,,x,0,0,0\n2026-10-02,Loan 1,Interest Accrual,0,10,0,99'
    const read = readStatement(csv)
    const r = applyLoanMapping(read, suggestLoanMapping(read), loans, null)
    expect(r.rows).toHaveLength(3)
    expect(r.errors).toHaveLength(2)
    expect(r.errors[0]).toMatch(/^Line 5: date "not-a-date".*loan "Loan 9"/)
    expect(r.errors[1]).toMatch(/^Line 6: total 99 does not equal/)
  })

  it('says so when the mapping does not fit the file', () => {
    const r = applyLoanMapping(readStatement('When,What\n1,2'), suggestLoanMapping(readStatement(workbookCsv)), loans, 'L1')
    expect(r.rows).toEqual([])
    expect(r.errors[0]).toMatch(/Mapping does not fit this file: date column "Date"/)
  })

  it('refuses a mapping with no amounts', () => {
    const read = readStatement(workbookCsv)
    const m: Partial<ReturnType<typeof suggestLoanMapping>> = { ...suggestLoanMapping(read) }
    delete m.principal
    delete m.interest
    delete m.fees
    const r = applyLoanMapping(read, m as ReturnType<typeof suggestLoanMapping>, loans, 'L1')
    expect(r.errors[0]).toMatch(/at least one of principal, interest or fees/)
  })
})

describe('date format fallback', () => {
  const m = { headerRow: 1, flip: { principal: false, interest: false, fees: false }, date: 'Date', dateFormat: 'dmy' as const, description: 'Description', principal: 'Principal', interest: 'Interest' }
  const ref = [{ id: 'L1', name: 'UAS Loan 1' }]
  it('reads month-first dates even when the mapping says day-first, but never reinterprets dates that already parse', () => {
    const read = readStatement(['Date,Description,Principal,Interest', '11/26/2026,Payment,-10,-1', '10/31/2026,Payment,-10,-1'].join('\n'), 1)
    const r = applyLoanMapping(read, m, ref, 'L1')
    expect(r.errors).toEqual([])
    expect(r.rows.map((x) => x.date)).toEqual(['2026-11-26', '2026-10-31'])
    const ok = applyLoanMapping(readStatement(['Date,Description,Principal,Interest', '05/06/2026,Payment,-10,-1'].join('\n'), 1), m, ref, 'L1')
    expect(ok.rows[0]!.date).toBe('2026-06-05')
  })
})

describe('matching, occurrences and summary', () => {
  it('matches loans by exact name or by a trailing label', () => {
    expect(matchLoan('UAS Loan 2', loans)?.id).toBe('L2')
    expect(matchLoan('loan 1', loans)?.id).toBe('L1')
    const numbered = [{ ...loans[0]!, loan_number: '360021747374' }, { ...loans[1]!, loan_number: '360021592791' }]
    expect(matchLoan('360021592791', numbered)?.id).toBe(loans[1]!.id)
    expect(matchLoan('Loan 360021747374', numbered)?.id).toBe(loans[0]!.id)
    expect(loanLabel(numbered[0]!)).toBe(`${loans[0]!.name} · 360021747374`)
    expect(loanLabel(loans[0]!)).toBe(loans[0]!.name)
    expect(matchLoan('Loan 3', loans)).toBeUndefined()
    expect(matchLoan('', loans)).toBeUndefined()
  })

  it('numbers identical lines so both are kept, identically across overlapping files', () => {
    const line = (date: string, interest: number) => ({ line: 1, loan_id: 'L1', date, description: 'Interest Accrual', principal: 0, interest, fees: 0, balance: null })
    const a = withOccurrence([line('2026-09-30', 10), line('2026-09-30', 10), line('2026-10-01', 10)])
    expect(a.map((r) => r.occurrence)).toEqual([1, 2, 1])
    const b = withOccurrence([line('2026-09-30', 10), line('2026-09-30', 10)]) // an overlapping statement
    expect(a.slice(0, 2).map(storedKey)).toEqual(b.map(storedKey))
    expect(loanLineKey(a[0]!)).not.toBe(loanLineKey(a[2]!))
  })

  it('summarises a statement', () => {
    const read = readStatement(workbookCsv)
    const r = applyLoanMapping(read, suggestLoanMapping(read), loans, null)
    const s = summariseLoanLines(r.rows)
    expect(s).toMatchObject({ count: 3, from: '2026-09-30', to: '2026-10-01' })
    expect(s.net.toNumber()).toBeCloseTo(251.5 - 1000 + 5000, 6)
  })
})
