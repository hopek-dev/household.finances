import { describe, expect, it } from 'vitest'
import { parseAmount, parseCsv, parseDate } from './loan-csv'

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
