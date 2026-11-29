import { addDays, addMonths, format, getDaysInMonth, parseISO } from 'date-fns'

/**
 * What "a month" means. A month is named after where most of it falls: with a start day of 26, November runs from
 * 26 October to 25 November. Start days of 16 or later begin in the month before; 15 or earlier begin in the month itself
 * (1 = the calendar month). Rules change the day from a given month on (a new job); one-off dates move a single start
 * (payday brought forward for a weekend).
 */
export interface MonthConfig {
  rules: { from: string; day: number }[]
  /** Month (YYYY-MM) to the exact date (YYYY-MM-DD) it starts. */
  starts: Record<string, string>
}

export const CALENDAR_MONTHS: MonthConfig = { rules: [], starts: {} }

const YM = /^\d{4}-(0[1-9]|1[0-2])$/
const YMD = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const iso = (d: Date) => format(d, 'yyyy-MM-dd')
export const addMonthsToYm = (ym: string, n: number) => format(addMonths(parseISO(`${ym}-01`), n), 'yyyy-MM')

/** The `month_start_rules` assumption (JSON); bad entries are ignored, and nothing stored means calendar months. */
export function parseMonthConfig(text: unknown): MonthConfig {
  if (typeof text !== 'string' || text === '') return CALENDAR_MONTHS
  try {
    const v = JSON.parse(text) as { rules?: unknown; starts?: unknown }
    const rules = (Array.isArray(v.rules) ? (v.rules as { from?: unknown; day?: unknown }[]) : [])
      .filter((r): r is { from: string; day: number } => typeof r.from === 'string' && YM.test(r.from) && Number.isInteger(r.day) && (r.day as number) >= 1 && (r.day as number) <= 31)
      .sort((a, b) => a.from.localeCompare(b.from))
    const starts = Object.fromEntries(Object.entries(v.starts ?? {}).filter((e): e is [string, string] => YM.test(e[0]) && typeof e[1] === 'string' && YMD.test(e[1])))
    return { rules, starts }
  } catch {
    return CALENDAR_MONTHS
  }
}

/** First day of the month named `ym`. */
export function periodStart(ym: string, cfg: MonthConfig): string {
  const exact = cfg.starts[ym]
  if (exact) return exact
  const day = [...cfg.rules].reverse().find((r) => r.from <= ym)?.day ?? 1
  const base = parseISO(`${day > 15 ? addMonthsToYm(ym, -1) : ym}-01`)
  return iso(addDays(base, Math.min(day, getDaysInMonth(base)) - 1))
}

/** Last day of the month named `ym`: the day before the next one starts, so months never overlap or leave gaps. */
export const periodEnd = (ym: string, cfg: MonthConfig): string => iso(addDays(parseISO(periodStart(addMonthsToYm(ym, 1), cfg)), -1))

/** The name (YYYY-MM) of the month a date falls in. */
export function monthOfDate(date: string, cfg: MonthConfig): string {
  const calendar = date.slice(0, 7)
  for (let offset = 3; offset >= -3; offset--) {
    const ym = addMonthsToYm(calendar, offset)
    if (periodStart(ym, cfg) <= date) return ym
  }
  return calendar
}

export type PeriodStatus = 'complete' | 'current' | 'future'

export function periodStatus(ym: string, cfg: MonthConfig, today: string): PeriodStatus {
  if (periodEnd(ym, cfg) < today) return 'complete'
  return periodStart(ym, cfg) <= today ? 'current' : 'future'
}
