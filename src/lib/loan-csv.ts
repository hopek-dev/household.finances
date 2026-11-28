import Decimal from 'decimal.js'

/** Splits CSV text into rows of cells (RFC 4180: quoted cells, doubled quotes, CRLF or LF, optional BOM). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      if (row.some((c) => c.trim() !== '')) rows.push(row)
      row = []
    } else cell += ch
  }
  row.push(cell)
  if (row.some((c) => c.trim() !== '')) rows.push(row)
  return rows
}

export interface LoanRef {
  id: string
  name: string
}

export interface ParsedLoanRow {
  loan_id: string
  date: string
  description: string
  principal: number
  interest: number
  fees: number
}

export interface LoanCsvResult {
  rows: ParsedLoanRow[]
  /** One message per rejected line, with its line number in the file. */
  errors: string[]
}

const HEADERS: Record<string, string[]> = {
  date: ['date'],
  loan: ['loanid', 'loan id', 'loan'],
  description: ['description'],
  principal: ['principal'],
  interest: ['interest'],
  fees: ['fees', 'fee'],
  total: ['total'],
}

/** Accepts YYYY-MM-DD or DD/MM/YYYY (UK order). Anything else is rejected rather than guessed. */
export function parseDate(raw: string): string | null {
  const s = raw.trim()
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/.exec(s)
  const uk = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  let y: string | undefined, m: string | undefined, d: string | undefined
  if (iso) [, y, m, d] = iso
  else if (uk) [, d, m, y] = uk
  if (!y || !m || !d) return null
  const out = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`
  const t = new Date(`${out}T00:00:00Z`)
  return Number.isNaN(t.getTime()) || t.toISOString().slice(0, 10) !== out ? null : out
}

/** "1,234.50", "$1,234.50", "(12.30)" and "-12.30" all parse; blank means 0; anything else is rejected. */
export function parseAmount(raw: string): number | null {
  const s = raw.trim()
  if (s === '') return 0
  const negative = /^\(.*\)$/.test(s) || s.startsWith('-')
  const digits = s.replace(/[()£$€,\s-]/g, '')
  if (!/^\d+(\.\d+)?$/.test(digits)) return null
  const v = new Decimal(digits)
  return (negative ? v.negated() : v).toDecimalPlaces(4).toNumber()
}

export function parseLoanCsv(text: string, loans: LoanRef[]): LoanCsvResult {
  const table = parseCsv(text)
  const header = table[0]?.map((h) => h.trim().toLowerCase()) ?? []
  const col: Record<string, number> = {}
  for (const [key, names] of Object.entries(HEADERS)) col[key] = header.findIndex((h) => names.includes(h))
  const missing = ['date', 'loan', 'description', 'principal', 'interest'].filter((k) => col[k]! < 0)
  if (missing.length > 0) {
    return { rows: [], errors: [`Missing column(s): ${missing.join(', ')}. Expected headers: Date, LoanID, Description, Principal, Interest, Fees (Total optional).`] }
  }

  const loanFor = (label: string) => {
    const l = label.trim().toLowerCase()
    return loans.find((x) => x.name.toLowerCase() === l) ?? loans.find((x) => x.name.toLowerCase().endsWith(l) && l !== '')
  }

  const rows: ParsedLoanRow[] = []
  const errors: string[] = []
  table.slice(1).forEach((cells, i) => {
    const line = i + 2
    const get = (k: string) => (col[k]! >= 0 ? (cells[col[k]!] ?? '') : '')
    const date = parseDate(get('date'))
    const loan = loanFor(get('loan'))
    const principal = parseAmount(get('principal'))
    const interest = parseAmount(get('interest'))
    const fees = parseAmount(get('fees'))
    const problems: string[] = []
    if (!date) problems.push(`date "${get('date')}" (use YYYY-MM-DD or DD/MM/YYYY)`)
    if (!loan) problems.push(`loan "${get('loan')}" is not one of: ${loans.map((l) => l.name).join(', ')}`)
    if (principal === null) problems.push(`principal "${get('principal')}"`)
    if (interest === null) problems.push(`interest "${get('interest')}"`)
    if (fees === null) problems.push(`fees "${get('fees')}"`)
    if (get('description').trim() === '') problems.push('description is empty')
    if (problems.length === 0 && col.total! >= 0 && get('total').trim() !== '') {
      const total = parseAmount(get('total'))
      if (total === null || new Decimal(principal!).plus(interest!).plus(fees!).minus(total).abs().gt(0.01)) {
        problems.push(`total ${get('total')} does not equal principal + interest + fees`)
      }
    }
    if (problems.length > 0) errors.push(`Line ${line}: ${problems.join('; ')}`)
    else rows.push({ loan_id: loan!.id, date: date!, description: get('description').trim(), principal: principal!, interest: interest!, fees: fees! })
  })
  return { rows, errors }
}
