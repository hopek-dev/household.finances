import Decimal from 'decimal.js'
import { numberOccurrences } from './loan-ledger'
import { parseAmount } from './loan-csv'
import { guessDateFormat, parseStatementDate, type DateFormat, type ReadStatement } from './statement-csv'

/**
 * How to read one loan's statement CSV. The ledger needs principal, interest and fees as separate signed
 * amounts (disbursement and capitalised amounts positive, repayments negative), exactly like the
 * workbook's Loan Transactions tab. A statement with only a single amount column cannot be split safely:
 * a payment is sometimes all interest, sometimes all principal and usually both, so it is not guessed.
 */
export interface LoanStatementMapping {
  headerRow: number
  date: string
  dateFormat: DateFormat
  description: string
  principal?: string
  interest?: string
  fees?: string
  /** Negate a column when the statement shows repayments as positive numbers. */
  flip: { principal: boolean; interest: boolean; fees: boolean }
  /**
   * Some statements show every amount unsigned. Lines whose description contains any of these words
   * (comma-separated, case-insensitive; e.g. "payment, reversal") have all their amounts negated.
   */
  negateWhen?: string
  /** A column holding the loan ("Loan 1"); otherwise every line belongs to the loan chosen for the file. */
  loan?: string
  /** A total column, checked against principal + interest + fees when present. */
  total?: string
  /** A balance column (hint only). */
  balance?: string
}

export interface LoanRef {
  id: string
  name: string
  loan_number?: string | null
}

/** "UAS Loan 1 · 360021747374": the loan's name with the servicer's loan number, when it has one. */
export const loanLabel = (l: { name: string; loan_number?: string | null }) => (l.loan_number ? `${l.name} · ${l.loan_number}` : l.name)

export interface LoanLine {
  line: number
  loan_id: string
  date: string
  description: string
  principal: number
  interest: number
  fees: number
  balance: number | null
}

export interface MappedLoanStatement {
  rows: LoanLine[]
  errors: string[]
  /** Lines with no principal, interest or fee amount (headers repeated, notes, zero lines): skipped. */
  ignored: number
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const find = (headers: string[], names: string[]) => headers.find((h) => names.includes(norm(h)))

export function suggestLoanMapping(read: ReadStatement, headerRow = 1): LoanStatementMapping {
  const h = read.headers
  const date = find(h, ['date', 'transaction date', 'trans date', 'posting date', 'posted date', 'effective date', 'post date']) ?? h[0] ?? ''
  const dateIdx = h.indexOf(date)
  const sample = read.rows.slice(0, 20).map((r) => r.cells[dateIdx] ?? '')
  const pick = (names: string[]) => find(h, names)
  const principal = pick(['principal', 'principal amount'])
  const interest = pick(['interest', 'interest amount'])
  const fees = pick(['fees', 'fee', 'fee amount'])
  const loan = pick(['loanid', 'loan id', 'loan', 'loan name', 'account', 'account name'])
  const total = pick(['total', 'total amount'])
  const balance = pick(['balance', 'principal balance', 'outstanding balance', 'running balance'])
  return {
    headerRow,
    date,
    dateFormat: guessDateFormat(sample),
    description: find(h, ['description', 'details', 'transaction', 'transaction description', 'type', 'transaction type', 'narrative']) ?? h[2] ?? '',
    ...(principal ? { principal } : {}),
    ...(interest ? { interest } : {}),
    ...(fees ? { fees } : {}),
    flip: { principal: false, interest: false, fees: false },
    ...(loan ? { loan } : {}),
    ...(total ? { total } : {}),
    ...(balance ? { balance } : {}),
  }
}

/** Matches a loan label from a file ("Loan 1", "UAS Loan 1") to one of the loans: exact name, else a name ending in the label. */
export function matchLoan(label: string, loans: LoanRef[]): LoanRef | undefined {
  const l = label.trim().toLowerCase()
  if (l === '') return undefined
  const digits = l.replace(/\D/g, '')
  return (
    loans.find((x) => x.name.toLowerCase() === l) ??
    loans.find((x) => x.name.toLowerCase().endsWith(l)) ??
    (digits.length >= 4 ? loans.find((x) => x.loan_number === digits) : undefined)
  )
}

export function applyLoanMapping(read: ReadStatement, m: LoanStatementMapping, loans: LoanRef[], fileLoanId: string | null): MappedLoanStatement {
  const idx = (name: string | undefined) => (name ? read.headers.indexOf(name) : -1)
  const problems: string[] = []
  if (idx(m.date) < 0) problems.push(`date column "${m.date}" is not in this file`)
  if (idx(m.description) < 0) problems.push(`description column "${m.description}" is not in this file`)
  const amountCols = [m.principal, m.interest, m.fees].filter((c): c is string => Boolean(c))
  if (amountCols.length === 0) problems.push('map at least one of principal, interest or fees')
  for (const c of amountCols) if (idx(c) < 0) problems.push(`column "${c}" is not in this file`)
  if (m.loan && idx(m.loan) < 0) problems.push(`loan column "${m.loan}" is not in this file`)
  if (!m.loan && !fileLoanId) problems.push('choose which loan this file is for (or map a loan column)')
  if (problems.length > 0) return { rows: [], errors: [`Mapping does not fit this file: ${problems.join('; ')}.`], ignored: 0 }

  const rows: LoanLine[] = []
  const errors: string[] = []
  let ignored = 0
  // A saved or guessed date format that cannot read every date is replaced by one that can (US servicer files are month-first).
  const dates = read.rows.filter((r) => !r.cells.every((c) => c.trim() === '')).map((r) => (r.cells[idx(m.date)] ?? '').trim())
  const dateFormat = ([m.dateFormat, 'mdy', 'dmy', 'iso', 'dmy_text'] as DateFormat[]).find((f) => dates.every((d) => parseStatementDate(d, f))) ?? m.dateFormat
  const words = (m.negateWhen ?? '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean)
  for (const { line, cells } of read.rows) {
    const cell = (name: string | undefined) => (idx(name) >= 0 ? (cells[idx(name)] ?? '').trim() : '')
    if (cells.every((c) => c.trim() === '')) continue
    const bad: string[] = []
    const date = parseStatementDate(cell(m.date), dateFormat)
    if (!date) bad.push(`date "${cell(m.date)}" (read as ${dateFormat})`)
    const description = cell(m.description)
    if (description === '') bad.push('description is empty')
    let loanId = fileLoanId
    if (m.loan) {
      const hit = matchLoan(cell(m.loan), loans)
      if (hit) loanId = hit.id
      else bad.push(`loan "${cell(m.loan)}" is not one of: ${loans.map((l) => l.name).join(', ')}`)
    }
    const amount = (col: string | undefined, flip: boolean): number | null => {
      if (!col) return 0
      const v = parseAmount(cell(col))
      if (v === null) {
        bad.push(`${col} "${cell(col)}"`)
        return null
      }
      return flip && v !== 0 ? new Decimal(v).negated().toNumber() : v
    }
    let principal = amount(m.principal, m.flip.principal)
    let interest = amount(m.interest, m.flip.interest)
    let fees = amount(m.fees, m.flip.fees)
    if (words.length > 0 && words.some((w) => description.toLowerCase().includes(w))) {
      const neg = (v: number | null) => (v === null || v === 0 ? v : new Decimal(v).negated().toNumber())
      principal = neg(principal)
      interest = neg(interest)
      fees = neg(fees)
    }
    if (bad.length === 0 && principal !== null && interest !== null && fees !== null) {
      if (principal === 0 && interest === 0 && fees === 0) {
        ignored++
        continue
      }
      if (m.total && cell(m.total) !== '') {
        const total = parseAmount(cell(m.total))
        const expected = new Decimal(principal).plus(interest).plus(fees)
        // A flipped total is flipped consistently only when all three flips agree; compare the absolute drift otherwise.
        const flipped = m.flip.principal || m.flip.interest || m.flip.fees ? new Decimal(total ?? NaN).negated() : new Decimal(total ?? NaN)
        if (total === null || (expected.minus(new Decimal(total)).abs().gt(0.01) && expected.minus(flipped).abs().gt(0.01))) {
          bad.push(`total ${cell(m.total)} does not equal principal + interest + fees`)
        }
      }
    }
    if (bad.length > 0 || !date || !loanId || principal === null || interest === null || fees === null) {
      errors.push(`Line ${line}: ${bad.join('; ') || 'could not be read'}`)
      continue
    }
    const bal = m.balance && cell(m.balance) !== '' ? parseAmount(cell(m.balance)) : null
    rows.push({ line, loan_id: loanId, date, description, principal, interest, fees, balance: bal })
  }
  return { rows, errors, ignored }
}

export interface LoanLineWithOccurrence extends LoanLine {
  occurrence: number
}

/**
 * Numbers identical lines (same loan, date, description and amounts) 1, 2, ... in file order, so two genuine
 * identical charges on one day are both kept, and an overlapping statement numbers the same lines the same way.
 */
export function withOccurrence(rows: LoanLine[]): LoanLineWithOccurrence[] {
  return numberOccurrences(rows)
}

export const loanLineKey = (r: Pick<LoanLine, 'loan_id' | 'date' | 'description' | 'principal' | 'interest' | 'fees'>) =>
  [r.loan_id, r.date, r.description, r.principal.toFixed(4), r.interest.toFixed(4), r.fees.toFixed(4)].join('|')

/** The same identity as stored rows (with their occurrence), for telling new lines from known ones. */
export const storedKey = (r: Pick<LoanLine, 'loan_id' | 'date' | 'description' | 'principal' | 'interest' | 'fees'> & { occurrence: number }) => `${loanLineKey(r)}|${r.occurrence}`

export function summariseLoanLines(rows: LoanLine[]) {
  const dates = rows.map((r) => r.date).sort()
  const sum = (f: (r: LoanLine) => number) => rows.reduce((a, r) => a.plus(f(r)), new Decimal(0))
  return {
    count: rows.length,
    from: dates[0] ?? null,
    to: dates[dates.length - 1] ?? null,
    principal: sum((r) => r.principal),
    interest: sum((r) => r.interest),
    fees: sum((r) => r.fees),
    net: sum((r) => r.principal + r.interest + r.fees),
  }
}
