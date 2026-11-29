import { format, parseISO, subDays } from 'date-fns'
import { addMonthsToYm, monthOfDate, periodEnd, periodStart, type MonthConfig } from '@/lib/finance'

/** The quick choices for which dates to show; "custom" takes the two dates typed. */
export const PERIODS = [
  ['all', 'All dates'],
  ['month', 'This month'],
  ['lastMonth', 'Last month'],
  ['30', 'Last 30 days'],
  ['90', 'Last 90 days'],
  ['year', 'This year'],
  ['custom', 'Custom range'],
] as const
export type Period = (typeof PERIODS)[number][0]

/** The first and last date (inclusive, YYYY-MM-DD) of a choice. "This month" follows the household's own month. */
export function periodRange(period: Period, today: string, months: MonthConfig, custom: { from: string; to: string }): { from?: string; to?: string } {
  const name = monthOfDate(today, months)
  const named = (ym: string) => ({ from: periodStart(ym, months), to: periodEnd(ym, months) })
  switch (period) {
    case 'all':
      return {}
    case 'month':
      return named(name)
    case 'lastMonth':
      return named(addMonthsToYm(name, -1))
    case '30':
    case '90':
      return { from: format(subDays(parseISO(today), Number(period) - 1), 'yyyy-MM-dd'), to: today }
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today }
    case 'custom': {
      // Either end may be left open; dates typed the wrong way round are swapped.
      const [from, to] = custom.from && custom.to && custom.from > custom.to ? [custom.to, custom.from] : [custom.from, custom.to]
      return { ...(from ? { from } : {}), ...(to ? { to } : {}) }
    }
  }
}
