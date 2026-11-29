import Decimal from 'decimal.js'
import { parseAmount, parseCsv, parseDate } from './loan-csv'

export type DateFormat = 'iso' | 'dmy' | 'mdy' | 'dmy_text'

/** How to read one account's CSV. Saved per statement source after the first good import. */
export interface StatementMapping {
  /** 1-based line holding the column headings (banks often put notes above them). */
  headerRow: number
  date: string
  dateFormat: DateFormat
  description: string
  amountMode: 'single' | 'split'
  /** single: one signed column. */
  amount?: string
  /** split: separate money-out and money-in columns, each a positive number. */
  debit?: string
  credit?: string
  /** single: true when purchases are shown as positive numbers (common on card statements). */
  spendIsPositive: boolean
  /** A unique id per transaction, when the file has one (Wise has). Makes re-imports exact. */
  reference?: string
  /** A running or closing balance column, used only to suggest the closing balance. */
  balance?: string
  /** A currency column; otherwise `defaultCurrency` applies to every row. */
  currency?: string
  defaultCurrency: string
}

export interface StatementRow {
  /** Line number in the file, for error messages. */
  line: number
  date: string
  /** Negative = money out (spend), positive = money in: the same convention as every other transaction. */
  amount: number
  currency: string
  description: string
  reference: string | null
  balance: number | null
}

export interface ReadStatement {
  headers: string[]
  /** Data rows with their 1-based file line numbers. */
  rows: { line: number; cells: string[] }[]
}

export function readStatement(text: string, headerRow = 1): ReadStatement {
  // parseCsv drops blank lines, so line numbers are of the non-blank lines; that is what users see in a spreadsheet.
  const table = parseCsv(text)
  const headers = (table[headerRow - 1] ?? []).map((h) => h.trim())
  const rows = table.slice(headerRow).map((cells, i) => ({ line: headerRow + 1 + i, cells }))
  return { headers, rows }
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

/** Reads a date in the chosen format; returns null rather than guessing. */
export function parseStatementDate(raw: string, format: DateFormat): string | null {
  const s = raw.trim()
  if (format === 'iso') return /^\d{4}-\d{2}-\d{2}/.test(s) ? parseDate(s) : null
  if (format === 'dmy') return /^\d{1,2}\/\d{1,2}\/\d{4}/.test(s) ? parseDate(s.split(' ')[0]!) : null
  if (format === 'mdy') {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s)
    return m ? parseDate(`${m[2]}/${m[1]}/${m[3]}`) : null
  }
  // "05 Nov 2026", "5 November 2026", "05-Nov-2026"
  const t = /^(\d{1,2})[ -]([A-Za-z]{3})[A-Za-z]*[ ,-]+(\d{4})$/.exec(s.replace(/,/g, ' ').replace(/\s+/g, ' '))
  const month = t ? MONTHS.indexOf(t[2]!.toLowerCase()) : -1
  return t && month >= 0 ? parseDate(`${t[1]}/${month + 1}/${t[3]}`) : null
}

const DATE_HEADINGS = ['date', 'transaction date', 'trans date', 'posting date', 'posted date', 'created on', 'datetime']
const AMOUNT_HEADINGS = ['amount', 'value', 'transaction amount', 'debit', 'credit', 'money out', 'money in', 'paid out', 'paid in', 'withdrawal', 'withdrawals', 'deposit', 'deposits']

/**
 * The line holding the column headings. Card and bank exports often start with notes (account number,
 * period), so look in the first 15 lines for one with a date heading and an amount heading; otherwise
 * the first line that has several filled cells; otherwise line 1.
 */
export function detectHeaderRow(text: string): number {
  const table = parseCsv(text).slice(0, 15)
  const known = table.findIndex((row) => {
    const h = row.map((c) => c.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
    return h.some((c) => DATE_HEADINGS.includes(c)) && h.some((c) => AMOUNT_HEADINGS.includes(c))
  })
  if (known >= 0) return known + 1
  const wide = table.findIndex((row) => row.filter((c) => c.trim() !== '').length >= 3)
  return wide >= 0 ? wide + 1 : 1
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const find = (headers: string[], names: string[]) => headers.find((h) => names.includes(norm(h)))

/** Guesses the date format from sample values: day-first unless a month-first or ISO value proves otherwise. */
export function guessDateFormat(samples: string[]): DateFormat {
  const vals = samples.map((s) => s.trim()).filter(Boolean)
  if (vals.some((v) => /^\d{4}-\d{2}-\d{2}/.test(v))) return 'iso'
  if (vals.some((v) => /^\d{1,2}[ -](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(v))) return 'dmy_text'
  const slash = vals.map((v) => /^(\d{1,2})\/(\d{1,2})\/\d{4}/.exec(v)).filter((m): m is RegExpExecArray => m !== null)
  if (slash.some((m) => Number(m[2]) > 12) && !slash.some((m) => Number(m[1]) > 12)) return 'mdy'
  return 'dmy' // UK default
}

/**
 * A saved or suggested date format that cannot read this file gives way to one that reads every date in it
 * (day-first before month-first). Otherwise the mapping is left as it is, so the problems are shown.
 */
export function fitDateFormat(read: ReadStatement, m: StatementMapping): StatementMapping {
  const column = read.headers.indexOf(m.date)
  const dates = column < 0 ? [] : read.rows.map((r) => (r.cells[column] ?? '').trim())
  const reads = (format: DateFormat) => dates.every((d) => parseStatementDate(d, format) !== null)
  if (dates.length === 0 || reads(m.dateFormat)) return m
  const fits = (['dmy', 'iso', 'dmy_text', 'mdy'] as const).find(reads)
  return fits ? { ...m, dateFormat: fits } : m
}

/** A starting mapping from the headings and a few rows. The person confirms it in the preview. */
export function suggestMapping(read: ReadStatement, headerRow = 1): StatementMapping {
  const h = read.headers
  const col = (name: string | undefined) => (name ? h.indexOf(name) : -1)
  const date = find(h, ['date', 'transaction date', 'trans date', 'posting date', 'posted date', 'created on', 'datetime']) ?? h[0] ?? ''
  const description = find(h, ['description', 'details', 'transaction description', 'narrative', 'merchant', 'payee', 'reference', 'memo']) ?? h[1] ?? ''
  const debit = find(h, ['debit', 'money out', 'paid out', 'withdrawal', 'withdrawals', 'debit amount'])
  const credit = find(h, ['credit', 'money in', 'paid in', 'deposit', 'deposits', 'credit amount'])
  const amount = find(h, ['amount', 'value', 'transaction amount'])
  const sample = read.rows.slice(0, 20).map((r) => r.cells[col(date)] ?? '')
  return {
    headerRow,
    date,
    dateFormat: guessDateFormat(sample),
    description,
    amountMode: debit && credit && !amount ? 'split' : 'single',
    ...(amount ? { amount } : {}),
    ...(debit ? { debit } : {}),
    ...(credit ? { credit } : {}),
    spendIsPositive: false,
    ...(find(h, ['id', 'transferwise id', 'transaction id', 'reference number', 'transaction reference']) ? { reference: find(h, ['id', 'transferwise id', 'transaction id', 'reference number', 'transaction reference'])! } : {}),
    ...(find(h, ['balance', 'running balance', 'closing balance']) ? { balance: find(h, ['balance', 'running balance', 'closing balance'])! } : {}),
    ...(find(h, ['currency', 'ccy']) ? { currency: find(h, ['currency', 'ccy'])! } : {}),
    defaultCurrency: 'GBP',
  }
}

export interface MappedStatement {
  rows: StatementRow[]
  /** One message per rejected line. */
  errors: string[]
}

export function applyMapping(read: ReadStatement, m: StatementMapping): MappedStatement {
  const idx = (name: string | undefined) => (name ? read.headers.indexOf(name) : -1)
  const need: [string, string | undefined][] = [
    ['date', m.date],
    ['description', m.description],
    ...(m.amountMode === 'single' ? ([['amount', m.amount]] as [string, string | undefined][]) : ([['debit', m.debit], ['credit', m.credit]] as [string, string | undefined][])),
  ]
  const missing = need.filter(([, name]) => idx(name) < 0).map(([what, name]) => `${what} column${name ? ` "${name}"` : ''} is not in this file`)
  if (missing.length > 0) return { rows: [], errors: [`Mapping does not fit this file: ${missing.join('; ')}.`] }

  const rows: StatementRow[] = []
  const errors: string[] = []
  for (const { line, cells } of read.rows) {
    const cell = (name: string | undefined) => (idx(name) >= 0 ? (cells[idx(name)] ?? '').trim() : '')
    const date = parseStatementDate(cell(m.date), m.dateFormat)
    const description = cell(m.description)
    const problems: string[] = []
    if (!date) problems.push(`date "${cell(m.date)}" (read as ${m.dateFormat})`)

    let amount: number | null = null
    if (m.amountMode === 'single') {
      const v = parseAmount(cell(m.amount))
      if (v === null || cell(m.amount) === '') problems.push(`amount "${cell(m.amount)}"`)
      else amount = m.spendIsPositive ? new Decimal(v).negated().toNumber() : v
    } else {
      const d = parseAmount(cell(m.debit))
      const c = parseAmount(cell(m.credit))
      if (d === null || c === null) problems.push(`debit/credit "${cell(m.debit)}" / "${cell(m.credit)}"`)
      else if (d === 0 && c === 0) problems.push('no amount in the debit or credit column')
      else amount = new Decimal(c).abs().minus(new Decimal(d).abs()).toNumber()
    }
    if (problems.length > 0 || amount === null || !date) {
      errors.push(`Line ${line}: ${problems.join('; ')}`)
      continue
    }
    const balance = m.balance && cell(m.balance) !== '' ? parseAmount(cell(m.balance)) : null
    rows.push({
      line,
      date,
      amount,
      currency: (cell(m.currency) || m.defaultCurrency).toUpperCase(),
      description,
      reference: cell(m.reference) || null,
      balance,
    })
  }
  return { rows, errors }
}

export interface StatementTxnRow extends StatementRow {
  external_id: string
}

/**
 * Stable ids so overlapping statements never duplicate a transaction. With a reference column the id is
 * the reference. Without one, two identical lines on the same day (two coffees) keep distinct ids by an
 * occurrence number, which stays the same when the same days appear in another statement.
 */
export function withExternalIds(rows: StatementRow[], accountKey: string): StatementTxnRow[] {
  const seen = new Map<string, number>()
  return rows.map((r) => {
    if (r.reference) return { ...r, external_id: `${accountKey}|ref:${r.reference}` }
    const base = `${accountKey}|${r.date}|${r.amount.toFixed(4)}|${r.description.trim().toLowerCase().replace(/\s+/g, ' ')}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    return { ...r, external_id: `${base}|${n}` }
  })
}

export interface StatementSummary {
  count: number
  from: string | null
  to: string | null
  moneyIn: Decimal
  moneyOut: Decimal
  /** Balance on the latest-dated row that has one (a hint for the closing balance). */
  lastBalance: number | null
}

export function summariseStatement(rows: StatementRow[]): StatementSummary {
  const dated = [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.line - b.line))
  const withBalance = [...dated].reverse().find((r) => r.balance !== null)
  return {
    count: rows.length,
    from: dated[0]?.date ?? null,
    to: dated[dated.length - 1]?.date ?? null,
    moneyIn: rows.filter((r) => r.amount > 0).reduce((a, r) => a.plus(r.amount), new Decimal(0)),
    moneyOut: rows.filter((r) => r.amount < 0).reduce((a, r) => a.plus(r.amount).negated().negated(), new Decimal(0)).abs(),
    lastBalance: withBalance?.balance ?? null,
  }
}

/** SHA-256 of the file text as hex, to recognise a file uploaded twice. */
export async function fileHash(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}
