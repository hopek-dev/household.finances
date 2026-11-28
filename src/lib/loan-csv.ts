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
