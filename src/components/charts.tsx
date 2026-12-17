import type { ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import { formatCompactGBP, formatMoney } from '@/lib/money'

/** Series colours in their fixed order (see index.css). A seventh series should be folded into "Other". */
export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-6)']

/** Shared axis, grid, tooltip and legend settings, so every chart reads the same. */
export const axisProps = { tick: { fontSize: 12, fill: 'var(--chart-ink)' }, stroke: 'var(--chart-axis)', tickLine: false } as const
export const gridProps = { stroke: 'var(--chart-grid)', vertical: false } as const
export const tooltipProps = {
  contentStyle: { borderRadius: 12, border: '1px solid var(--ring)', background: 'var(--color-surface-2)', color: 'var(--chart-text)', boxShadow: '0 12px 32px rgb(0 0 0 / 0.5)', fontSize: 13, padding: '8px 12px' },
  labelStyle: { fontWeight: 600, marginBottom: 4, color: 'var(--chart-text)' },
  itemStyle: { color: 'var(--chart-text)', padding: 0 },
  formatter: (v: unknown) => formatMoney(Number(v), 'GBP'),
} as const
export const legendProps = { verticalAlign: 'top', align: 'right', height: 28, iconType: 'circle', iconSize: 8, wrapperStyle: { fontSize: 13 }, formatter: (value: string) => <span style={{ color: 'var(--chart-ink)' }}>{value}</span> } as const
export const axisTitle = (value: string, side: 'x' | 'y') =>
  side === 'x'
    ? { value, position: 'insideBottom' as const, offset: 4, style: { fontSize: 12, fill: 'var(--chart-ink)' } }
    : { value, angle: -90, position: 'insideLeft' as const, style: { fontSize: 12, fill: 'var(--chart-ink)', textAnchor: 'middle' as const } }

export function ChartCard({ title, subtitle, actions, children, className }: { title: string; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Card className={className}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">{title}</h2>
          {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Card>
  )
}

/** A row of choices, one active: used to change what a chart shows. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-xl bg-black/30 p-1">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`min-h-8 rounded-lg px-3 text-xs font-medium transition-colors ${value === key ? 'bg-slate-200 text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}

export interface Slice {
  name: string
  value: number
  /** A fixed colour, so a category keeps it whichever others are present. */
  color?: string
}

const percent = (v: number, total: number) => (total === 0 ? '0%' : `${((v / total) * 100).toFixed(v / total < 0.1 ? 1 : 0)}%`)

/**
 * Parts of a whole as one segmented bar with a labelled key: every part has its name, amount and share in text, so
 * colour is never the only way to tell them apart. Hovering or focusing a row highlights its segment.
 */
export function ShareBar({ data, label, active, onActive }: { data: Slice[]; label: string; active?: string | null; onActive?: (name: string | null) => void }) {
  const shown = data.filter((d) => d.value > 0)
  const total = shown.reduce((a, d) => a + d.value, 0)
  return (
    <div>
      <div className="flex h-9 w-full gap-0.5 overflow-hidden rounded-lg" role="img" aria-label={`${label}: ${shown.map((d) => `${d.name} ${percent(d.value, total)}`).join(', ')}`}>
        {shown.map((d, i) => (
          <div
            key={d.name}
            title={`${d.name}: ${formatMoney(d.value, 'GBP')} (${percent(d.value, total)})`}
            onMouseEnter={() => onActive?.(d.name)}
            onMouseLeave={() => onActive?.(null)}
            className="transition-opacity"
            style={{ width: `${(d.value / total) * 100}%`, background: d.color ?? SERIES[i % SERIES.length], opacity: active && active !== d.name ? 0.3 : 1 }}
          />
        ))}
      </div>
      {/* One tile per part, in the bar's order: name, then amount and share together, so nothing has to be traced across a gap. */}
      <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(9.5rem,13rem))]">
        {shown.map((d, i) => (
          <li key={d.name}>
            <button
              type="button"
              onMouseEnter={() => onActive?.(d.name)}
              onMouseLeave={() => onActive?.(null)}
              onFocus={() => onActive?.(d.name)}
              onBlur={() => onActive?.(null)}
              style={{ borderLeftColor: d.color ?? SERIES[i % SERIES.length] }}
              className={`flex h-full w-full flex-col items-start rounded-lg border border-l-4 border-slate-200 px-3 py-2 text-left transition-colors hover:bg-slate-50 ${active === d.name ? 'bg-slate-100' : ''}`}
            >
              <span className="text-xs text-slate-600">{d.name}</span>
              <span className="mt-0.5 flex items-baseline gap-2">
                <span className="text-lg font-semibold tabular-nums">{percent(d.value, total)}</span>
                <span className="text-sm tabular-nums text-slate-500">{formatCompactGBP(d.value)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Amounts by name, largest first, as horizontal bars with the figure at the end of each. */
export function RankedBars({ data, label, limit = 10, valueLabel = 'Value' }: { data: Slice[]; label: string; limit?: number; valueLabel?: string }) {
  const sorted = [...data].filter((d) => d.value !== 0).sort((a, b) => b.value - a.value)
  const shown = sorted.length > limit ? [...sorted.slice(0, limit - 1), { name: `${sorted.length - limit + 1} smaller items`, value: sorted.slice(limit - 1).reduce((a, d) => a + d.value, 0) }] : sorted
  if (shown.length === 0) return <p className="text-sm text-slate-500">Nothing to show yet.</p>
  // Account names share long prefixes, so abbreviate those first: two ISAs must not truncate to the same label.
  const short = (s: string) => {
    // Drop a bracketed aside first; then keep both ends, which is where similar names differ.
    const t = s.replace('Stocks & Shares', 'S&S').replace(/\s*\([^)]*\)\s*$/, '')
    return t.length > 24 ? `${t.slice(0, 11)}…${t.slice(-12)}` : t
  }
  return (
    <div style={{ height: shown.length * 40 + 16 }} role="img" aria-label={`${label}: ${shown.map((d) => `${d.name} ${formatMoney(d.value, 'GBP')}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={shown} layout="vertical" margin={{ left: 0, right: 80, top: 0, bottom: 0 }}>
          <XAxis type="number" hide domain={[(min: number) => Math.min(0, min), 'dataMax']} />
          <YAxis type="category" dataKey="name" width={176} tickFormatter={short} {...axisProps} axisLine={false} interval={0} />
          <Tooltip cursor={{ fill: 'rgb(255 255 255 / 0.05)' }} {...tooltipProps} />
          <Bar dataKey="value" name={valueLabel} fill="var(--series-1)" radius={[0, 4, 4, 0]} barSize={22} isAnimationActive={false}>
            {shown.map((d) => (
              <Cell key={d.name} fill={d.value < 0 ? '#eb6263' : 'var(--series-1)'} />
            ))}
            <LabelList dataKey="value" position="right" formatter={(v) => formatCompactGBP(Number(v))} style={{ fontSize: 12, fontWeight: 600, fill: 'var(--chart-text)' }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Side-by-side columns over months or years, with a legend and a titled money axis. */
export function Columns({ data, x, series, label, yTitle = 'Pounds', height = 260 }: { data: Record<string, string | number | null>[]; x: string; series: { key: string; name: string }[]; label: string; yTitle?: string; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: 4, right: 4, top: 4 }} barGap={2}>
          <CartesianGrid {...gridProps} />
          <XAxis dataKey={x} {...axisProps} />
          <YAxis tickFormatter={formatCompactGBP} width={80} {...axisProps} axisLine={false} label={axisTitle(yTitle, 'y')} />
          <Tooltip cursor={{ fill: 'rgb(255 255 255 / 0.05)' }} {...tooltipProps} />
          <Legend {...legendProps} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Money over time. `stacked` areas show what a total is made of; otherwise lines compare series. */
export function Trend({
  data,
  x,
  series,
  label,
  xTitle,
  stacked = false,
  height = 320,
  yTitle = 'Pounds',
  format,
}: {
  data: Record<string, string | number | null>[]
  x: string
  series: { key: string; name: string; color?: string; dashed?: boolean }[]
  label: string
  xTitle: string
  stacked?: boolean
  height?: number
  yTitle?: string
  /** For figures that are not money, such as an exchange rate; the axis then starts near the data. */
  format?: (v: number) => string
}) {
  const common = (
    <>
      <CartesianGrid {...gridProps} />
      <XAxis dataKey={x} {...axisProps} minTickGap={24} height={44} label={axisTitle(xTitle, 'x')} />
      <YAxis tickFormatter={format ?? formatCompactGBP} width={80} {...axisProps} axisLine={false} label={axisTitle(yTitle, 'y')} {...(format ? { domain: ['auto', 'auto'] as const } : {})} />
      <Tooltip {...tooltipProps} {...(format ? { formatter: (v: unknown) => format(Number(v)) } : {})} />
      <Legend {...legendProps} />
    </>
  )
  const colour = (s: { color?: string }, i: number) => s.color ?? SERIES[i % SERIES.length]!
  return (
    <div style={{ height }} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height="100%">
        {stacked ? (
          <AreaChart data={data} margin={{ left: 4, right: 8, top: 4 }}>
            {common}
            {series.map((s, i) => (
              <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stackId="a" stroke={colour(s, i)} strokeWidth={1} fill={colour(s, i)} fillOpacity={0.9} isAnimationActive={false} />
            ))}
          </AreaChart>
        ) : (
          <LineChart data={data} margin={{ left: 4, right: 8, top: 4 }}>
            {common}
            {series.map((s, i) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={colour(s, i)} strokeWidth={2.5} {...(s.dashed ? { strokeDasharray: '6 4' } : {})} dot={false} isAnimationActive={false} />
            ))}
          </LineChart>
        )}
      </ResponsiveContainer>
    </div>
  )
}
