import { describe, expect, it } from 'vitest'
import { applyMapping, fitDateFormat, detectHeaderRow, fileHash, guessDateFormat, parseStatementDate, readStatement, suggestMapping, summariseStatement, withExternalIds, type StatementMapping } from './statement-csv'

describe('parseStatementDate', () => {
  it('reads each format and refuses to guess', () => {
    expect(parseStatementDate('2026-11-05', 'iso')).toBe('2026-11-05')
    expect(parseStatementDate('2026-11-05 14:03:00', 'iso')).toBe('2026-11-05')
    expect(parseStatementDate('05/11/2026', 'dmy')).toBe('2026-11-05')
    expect(parseStatementDate('11/05/2026', 'mdy')).toBe('2026-11-05')
    expect(parseStatementDate('05 Nov 2026', 'dmy_text')).toBe('2026-11-05')
    expect(parseStatementDate('5 November 2026', 'dmy_text')).toBe('2026-11-05')
    expect(parseStatementDate('05-Nov-2026', 'dmy_text')).toBe('2026-11-05')
    expect(parseStatementDate('05/11/2026', 'iso')).toBeNull()
    expect(parseStatementDate('31/02/2026', 'dmy')).toBeNull()
    expect(parseStatementDate('', 'dmy')).toBeNull()
  })

  it('guesses day-first unless a value proves otherwise', () => {
    expect(guessDateFormat(['05/11/2026', '06/11/2026'])).toBe('dmy')
    expect(guessDateFormat(['11/25/2026', '11/26/2026'])).toBe('mdy')
    expect(guessDateFormat(['2026-11-05'])).toBe('iso')
    expect(guessDateFormat(['05 Nov 2026'])).toBe('dmy_text')
    expect(guessDateFormat(['25/11/2026', '11/25/2026'])).toBe('dmy') // contradictory: stay with the UK default
  })
})

// A card statement: purchases positive, repayments negative, a preamble line above the headings.
const cardCsv = [
  'Statement for card ending 1234',
  'Date,Description,Amount',
  '05 Nov 2026,TESCO STORES 3412,23.45',
  '06 Nov 2026,AMAZON UK,"1,019.99"',
  '06 Nov 2026,PAYMENT RECEIVED - THANK YOU,-500.00',
  '07 Nov 2026,COFFEE,3.20',
  '07 Nov 2026,COFFEE,3.20',
].join('\n')

// A bank-style statement with separate money-out and money-in columns and a running balance.
const splitCsv = ['Date,Details,Paid out,Paid in,Balance', '01/11/2026,RENT,800.00,,1200.00', '03/11/2026,SALARY,,2000.00,3200.00'].join('\n')

// A Wise-style statement with a unique id and currency column.
const wiseCsv = ['ID,Date,Amount,Currency,Description,Running Balance', 'CARD-1,2026-11-02 10:00:00,-12.50,EUR,Cafe,87.50', 'TRANSFER-9,2026-11-03 09:00:00,100.00,EUR,Top up,187.50'].join('\n')

describe('mapping', () => {
  it('suggests a mapping from headings and sample dates', () => {
    const read = readStatement(cardCsv, 2)
    expect(read.headers).toEqual(['Date', 'Description', 'Amount'])
    const m = suggestMapping(read, 2)
    expect(m).toMatchObject({ headerRow: 2, date: 'Date', dateFormat: 'dmy_text', description: 'Description', amountMode: 'single', amount: 'Amount', spendIsPositive: false })

    const s = suggestMapping(readStatement(splitCsv))
    expect(s).toMatchObject({ amountMode: 'split', debit: 'Paid out', credit: 'Paid in', balance: 'Balance', dateFormat: 'dmy' })

    const w = suggestMapping(readStatement(wiseCsv))
    expect(w).toMatchObject({ reference: 'ID', currency: 'Currency', dateFormat: 'iso', balance: 'Running Balance' })
  })

  it('flips purchases to negative when the card shows them as positive', () => {
    const read = readStatement(cardCsv, 2)
    const m: StatementMapping = { ...suggestMapping(read, 2), spendIsPositive: true }
    const r = applyMapping(read, m)
    expect(r.errors).toEqual([])
    expect(r.rows.map((x) => x.amount)).toEqual([-23.45, -1019.99, 500, -3.2, -3.2])
    expect(r.rows[0]).toMatchObject({ date: '2026-11-05', currency: 'GBP', description: 'TESCO STORES 3412', line: 3 })
  })

  it('reads separate debit and credit columns and the balance', () => {
    const r = applyMapping(readStatement(splitCsv), suggestMapping(readStatement(splitCsv)))
    expect(r.errors).toEqual([])
    expect(r.rows.map((x) => x.amount)).toEqual([-800, 2000])
    expect(summariseStatement(r.rows)).toMatchObject({ count: 2, from: '2026-11-01', to: '2026-11-03', lastBalance: 3200 })
    expect(summariseStatement(r.rows).moneyIn.toNumber()).toBe(2000)
    expect(summariseStatement(r.rows).moneyOut.toNumber()).toBe(800)
  })

  it('takes currency and reference columns when present', () => {
    const r = applyMapping(readStatement(wiseCsv), suggestMapping(readStatement(wiseCsv)))
    expect(r.rows[0]).toMatchObject({ currency: 'EUR', reference: 'CARD-1', amount: -12.5, date: '2026-11-02' })
  })

  it('reports bad lines with their numbers and keeps the good ones', () => {
    const csv = 'Date,Description,Amount\n05/11/2026,OK,1.00\nnope,BAD DATE,2.00\n06/11/2026,BAD AMOUNT,abc\n07/11/2026,NO AMOUNT,'
    const read = readStatement(csv)
    const r = applyMapping(read, suggestMapping(read))
    expect(r.rows).toHaveLength(1)
    expect(r.errors).toHaveLength(3)
    expect(r.errors[0]).toMatch(/^Line 3: date "nope"/)
    expect(r.errors[1]).toMatch(/^Line 4: amount "abc"/)
    expect(r.errors[2]).toMatch(/^Line 5: amount ""/)
  })

  it('says so when the saved mapping does not fit the file', () => {
    const read = readStatement('When,What,How much\n1,2,3')
    const r = applyMapping(read, { ...suggestMapping(readStatement(cardCsv, 2), 2) })
    expect(r.rows).toEqual([])
    expect(r.errors[0]).toMatch(/Mapping does not fit this file: date column "Date" is not in this file/)
  })
})

describe('detectHeaderRow', () => {
  it('skips notes above the headings', () => {
    expect(detectHeaderRow(cardCsv)).toBe(2)
    expect(detectHeaderRow(splitCsv)).toBe(1)
    expect(detectHeaderRow(wiseCsv)).toBe(1)
    expect(detectHeaderRow(['Account: 1234', 'Period: Nov 2026', '', 'Date,Details,Money out,Money in', '01/11/2026,X,1,'].join('\n'))).toBe(3)
  })
  it('falls back to the first wide line, then line 1', () => {
    expect(detectHeaderRow(['note', 'When,What,How much', '1,2,3'].join('\n'))).toBe(2)
    expect(detectHeaderRow('just one line')).toBe(1)
    expect(detectHeaderRow('')).toBe(1)
  })
})

describe('external ids', () => {
  const rows = (csv: string, headerRow = 1) => {
    const read = readStatement(csv, headerRow)
    return applyMapping(read, suggestMapping(read, headerRow)).rows
  }

  it('keeps two identical lines on one day distinct, and is stable across overlapping files', () => {
    const a = withExternalIds(rows(cardCsv, 2), 'card1')
    const coffees = a.filter((r) => r.description === 'COFFEE')
    expect(coffees).toHaveLength(2)
    expect(new Set(coffees.map((c) => c.external_id)).size).toBe(2)

    // The same transactions in a later statement that overlaps by a few days get the same ids.
    const later = ['Date,Description,Amount', '06 Nov 2026,AMAZON UK,"1,019.99"', '07 Nov 2026,COFFEE,3.20', '07 Nov 2026,COFFEE,3.20', '08 Nov 2026,NEW,1.00'].join('\n')
    const b = withExternalIds(rows(later), 'card1')
    const idsA = new Set(a.map((r) => r.external_id))
    expect(b.filter((r) => idsA.has(r.external_id)).map((r) => r.description)).toEqual(['AMAZON UK', 'COFFEE', 'COFFEE'])
    expect(b.find((r) => r.description === 'NEW')).toBeDefined()
  })

  it('uses the reference when the file has one, and separates accounts', () => {
    const w = withExternalIds(rows(wiseCsv), 'wise1')
    expect(w[0]!.external_id).toBe('wise1|ref:CARD-1')
    expect(withExternalIds(rows(wiseCsv), 'wise2')[0]!.external_id).toBe('wise2|ref:CARD-1')
  })
})

describe('fileHash', () => {
  it('is stable and sensitive to content', async () => {
    expect(await fileHash('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(await fileHash('abc ')).not.toBe(await fileHash('abc'))
  })
})

describe('a remembered date format that does not fit the file', () => {
  const read = readStatement('Date,Description,Amount\n02/09/2026,SHOP,4.50\n31/08/2026,SHOP,2.00')
  const saved = { ...suggestMapping(read), dateFormat: 'iso' as const }

  it('gives way to the one that reads every date', () => {
    expect(fitDateFormat(read, saved).dateFormat).toBe('dmy')
    expect(applyMapping(read, fitDateFormat(read, saved)).errors).toEqual([])
  })

  it('is kept when it fits, or when nothing does', () => {
    expect(fitDateFormat(read, { ...saved, dateFormat: 'dmy' }).dateFormat).toBe('dmy')
    expect(fitDateFormat(readStatement('Date,Description,Amount\nsoon,SHOP,1'), saved).dateFormat).toBe('iso')
  })
})

