import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { addMonthsToYm, periodEnd, periodStart, withRule, type MonthConfig, type MonthRule } from '@/lib/finance'

const day = (d: string) => format(parseISO(d), 'd MMM yyyy')
const month = (ym: string) => format(parseISO(`${ym}-01`), 'MMMM yyyy')

/** Lets the household say when its month starts (payday), from which month, and move single months. */
export function MonthSettings({ config, currentMonth, onSave, saving }: { config: MonthConfig; currentMonth: string; onSave: (c: MonthConfig) => void; saving: boolean }) {
  const [scope, setScope] = useState<'this' | 'thisOn' | 'from' | 'range'>('thisOn')
  const [from, setFrom] = useState(currentMonth)
  const [to, setTo] = useState(currentMonth)
  const [startDay, setStartDay] = useState('26')
  const [oneMonth, setOneMonth] = useState(currentMonth)
  const [oneDate, setOneDate] = useState('')
  const dayNumber = Number(startDay)
  const validDay = Number.isInteger(dayNumber) && dayNumber >= 1 && dayNumber <= 31
  const first = scope === 'this' || scope === 'thisOn' ? currentMonth : from
  const rule: MonthRule | null =
    !validDay || first === '' || (scope === 'range' && (to === '' || to < first))
      ? null
      : { from: first, day: dayNumber, ...(scope === 'this' ? { to: first } : scope === 'range' ? { to } : {}) }
  const after = rule ? withRule(config, rule) : null
  const covers = (r: MonthRule) => (r.to === r.from ? `${month(r.from)} only` : r.to ? `${month(r.from)} to ${month(r.to)}` : `${month(r.from)} onwards`)

  return (
    <Card className="text-sm">
      <details open={config.rules.length === 0}>
        <summary className="cursor-pointer font-semibold">
          My month: {month(currentMonth)} runs {day(periodStart(currentMonth, config))} to {day(periodEnd(currentMonth, config))}
        </summary>
        <p className="my-2 text-slate-600">
          Set the day your salary lands. A day of 16 or later starts the month in the month before (26 means November is 26 October to 25 November); 1 is the calendar month. Choose which
          months it applies to. Where two rules cover the same month, the one saved last wins.
        </p>
        <ul className="mb-3 flex flex-col gap-1">
          {config.rules.length === 0 && <li className="text-slate-500">No rule yet: calendar months.</li>}
          {config.rules.map((r) => (
            <li key={`${r.from}-${r.to ?? ''}`} className="flex items-center gap-2">
              {covers(r)}: starts on day {r.day}
              <Button size="sm" variant="ghost" disabled={saving} aria-label={`Remove the rule for ${covers(r)}`} onClick={() => onSave({ ...config, rules: config.rules.filter((x) => x !== r) })}>
                Remove
              </Button>
            </li>
          ))}
          {Object.entries(config.starts)
            .sort()
            .map(([ym, date]) => (
              <li key={ym} className="flex items-center gap-2">
                {month(ym)} only: starts {day(date)}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={saving}
                  aria-label={`Remove the one-off start for ${month(ym)}`}
                  onClick={() => onSave({ ...config, starts: Object.fromEntries(Object.entries(config.starts).filter(([k]) => k !== ym)) })}
                >
                  Remove
                </Button>
              </li>
            ))}
        </ul>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Month starts on day">
            <Input aria-label="Month start day" inputMode="numeric" className="w-20" value={startDay} onChange={(e) => setStartDay(e.target.value)} />
          </Field>
          <Field label="Applies to">
            <Select aria-label="Rule applies to" className="w-64" value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
              <option value="this">{month(currentMonth)} only</option>
              <option value="thisOn">{month(currentMonth)} onwards</option>
              <option value="from">From a month I choose, onwards</option>
              <option value="range">A range of months I choose</option>
            </Select>
          </Field>
          {(scope === 'from' || scope === 'range') && (
            <Field label="From (month)">
              <Input aria-label="Rule from month" type="month" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
          )}
          {scope === 'range' && (
            <Field label="To (month, included)">
              <Input aria-label="Rule to month" type="month" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          )}
          <Button disabled={saving || !after} onClick={() => after && onSave(after)}>
            Save rule
          </Button>
        </div>
        {after && rule && (
          <p className="mt-2 text-slate-600">
            After saving:{' '}
            {[-1, 0, 1]
              .map((n) => addMonthsToYm(rule.from, n))
              .map((m) => `${month(m)} runs ${day(periodStart(m, after))} to ${day(periodEnd(m, after))}`)
              .join('; ')}
            .
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="Or move one month's start">
            <Input aria-label="One-off month to move" type="month" value={oneMonth} onChange={(e) => setOneMonth(e.target.value)} />
          </Field>
          <Field label="Starts on">
            <Input aria-label="One-off start date" type="date" value={oneDate} onChange={(e) => setOneDate(e.target.value)} />
          </Field>
          <Button variant="outline" disabled={saving || oneDate === '' || oneMonth === ''} onClick={() => onSave({ ...config, starts: { ...config.starts, [oneMonth]: oneDate } })}>
            Move start
          </Button>
        </div>
      </details>
    </Card>
  )
}
