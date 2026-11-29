import type { ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/ui/card'
import { formatCompactGBP, formatMoney } from '@/lib/money'

/** Series colours in their fixed order (see index.css). A seventh series should be folded into "Other". */
export const SERIES = ['var(--series-1)', 'var(--series-2)', 'var(--series-3)', 'var(--series-4)', 'var(--series-5)', 'var(--series-6)']

/** Shared axis, grid, tooltip and legend settings, so every chart reads the same. */
export const axisProps = { tick: { fontSize: 11, fill: 'var(--chart-ink)' }, stroke: 'var(--chart-axis)', tickLine: false } as const
export const gridProps = { stroke: 'var(--chart-grid)', vertical: false } as const
export const tooltipProps = {
  contentStyle: { borderRadius: 10, border: '1px solid #e2e8f0', boxShadow: '0 8px 24px rgb(15 23 42 / 0.10)', fontSize: 12 },
  labelStyle: { fontWeight: 600, marginBottom: 4 },
  itemStyle: { color: '#191919', padding: 0 },
  formatter: (v: unknown) => formatMoney(Number(v), 'GBP'),
} as const
export const legendProps = { verticalAlign: 'top', align: 'right', height: 28, iconType: 'circle', iconSize: 8, wrapperStyle: { fontSize: 12 }, formatter: (value: string) => <span style={{ color: '#475569' }}>{value}</span> } as const
export const axisTitle = (value: string, side: 'x' | 'y') =>
  side === 'x'
    ? { value, position: 'insideBottom' as const, offset: 4, style: { fontSize: 11, fill: 'var(--chart-ink)' } }
    : { value, angle: -90, position: 'insideLeft' as const, style: { fontSize: 11, fill: 'var(--chart-ink)', textAnchor: 'middle' as const } }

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
    <div role="group" aria-label={label} className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`min-h-8 rounded-lg px-3 text-xs font-medium transition-colors ${value === key ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'}`}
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
      <div className="flex h-6 w-full gap-0.5 overflow-hidden rounded-md" role="img" aria-label={`${label}: ${shown.map((d) => `${d.name} ${percent(d.value, total)}`).join(', ')}`}>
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
      <ul className="mt-3 grid gap-1 sm:grid-cols-2">
        {shown.map((d, i) => (
          <li key={d.name}>
            <button
              type="button"
              onMouseEnter={() => onActive?.(d.name)}
              onMouseLeave={() => onActive?.(null)}
              onFocus={() => onActive?.(d.name)}
              onBlur={() => onActive?.(null)}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-sm hover:bg-slate-100 ${active === d.name ? 'bg-slate-100' : ''}`}
            >
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: d.color ?? SERIES[i % SERIES.length] }} />
              <span className="min-w-0 flex-1 truncate">{d.name}</span>
              <span className="tabular-nums text-slate-700">{formatCompactGBP(d.value)}</span>
              <span className="w-12 text-right tabular-nums text-slate-500">{percent(d.value, total)}</span>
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
  const shown = sorted.length > limit ? [...sorted.slice(0, limit - 1), { name: `Other (${sorted.length - limit + 1})`, value: sorted.slice(limit - 1).reduce((a, d) => a + d.value, 0) }] : sorted
  if (shown.length === 0) return <p className="text-sm text-slate-500">Nothing to show yet.</p>
  // Account names share long prefixes, so abbreviate those first: two ISAs must not truncate to the same label.
  const short = (s: string) => {
    const t = s.replace('Stocks & Shares', 'S&S')
    return t.length > 22 ? `${t.slice(0, 10)}…${t.slice(-11)}` : t
  }
  return (
    <div style={{ height: shown.length * 34 + 24 }} role="img" aria-label={`${label}: ${shown.map((d) => `${d.name} ${formatMoney(d.value, 'GBP')}`).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={shown} layout="vertical" margin={{ left: 0, right: 56, top: 0, bottom: 0 }}>
          <XAxis type="number" hide domain={[(min: number) => Math.min(0, min), 'dataMax']} />
          <YAxis type="category" dataKey="name" width={132} tickFormatter={short} {...axisProps} axisLine={false} interval={0} />
          <Tooltip cursor={{ fill: 'rgb(15 23 42 / 0.04)' }} {...tooltipProps} />
          <Bar dataKey="value" name={valueLabel} fill="var(--series-1)" radius={[0, 4, 4, 0]} barSize={18} isAnimationActive={false}>
            {shown.map((d) => (
              <Cell key={d.name} fill={d.value < 0 ? '#ec4647' : 'var(--series-1)'} />
            ))}
            <LabelList dataKey="value" position="right" formatter={(v) => formatCompactGBP(Number(v))} style={{ fontSize: 11, fill: '#475569' }} />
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
          <YAxis tickFormatter={formatCompactGBP} width={60} {...axisProps} axisLine={false} label={axisTitle(yTitle, 'y')} />
          <Tooltip cursor={{ fill: 'rgb(15 23 42 / 0.04)' }} {...tooltipProps} />
          <Legend {...legendProps} />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
