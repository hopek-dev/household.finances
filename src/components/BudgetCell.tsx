import { useState } from 'react'
import type Decimal from 'decimal.js'
import { Button } from '@/components/ui/button'
import { Whole } from '@/components/ui/money'
import type { OutlookCell } from '@/lib/finance'

/**
 * One category-month. Click to type a value over it: an actual for a finished month, otherwise a forecast.
 * `manual` marks a hand-typed figure, which can be reset to the automatic one.
 */
export function BudgetCell({
  label,
  cell,
  empty,
  manual,
  soFar,
  hideForecast = false,
  onSave,
  onReset,
}: {
  label: string
  cell: OutlookCell
  /** A finished month with nothing recorded for this category. */
  empty: boolean
  manual: boolean
  /** For the month in progress: what has happened so far (an incomplete actual). */
  soFar?: Decimal | undefined
  /** With forecasts hidden, the month in progress shows only what has happened. */
  hideForecast?: boolean
  onSave: (v: number) => void
  onReset: () => void
}) {
  const [text, setText] = useState<string | null>(null)
  const actual = cell.source === 'actual'

  if (text === null) {
    return (
      <button
        type="button"
        aria-label={`${label}: edit`}
        title={soFar ? `Month not finished: ${soFar.toFixed(2)} so far, ${manual ? 'typed' : 'calculated'} forecast ${cell.value.toFixed(2)}` : manual ? 'Typed by hand' : actual ? 'From transactions' : 'Calculated forecast'}
        className={`w-full rounded px-0.5 py-0.5 text-right leading-tight hover:ring-1 hover:ring-slate-400 ${actual ? 'text-slate-900' : 'italic text-slate-600'} ${manual ? 'bg-amber-100' : ''}`}
        onClick={() => setText(empty ? '' : String(cell.value.toDecimalPlaces(2).toNumber()))}
      >
        {empty ? (
          <span className="text-slate-400">–</span>
        ) : soFar ? (
          <>
            <span className="block not-italic font-medium text-slate-900">
              <Whole value={soFar} />
            </span>
            {!hideForecast && (
              <span className="block text-[10px]">
                of <Whole value={cell.value} />
              </span>
            )}
          </>
        ) : (
          <Whole value={cell.value} />
        )}
      </button>
    )
  }

  const commit = () => {
    const v = Number(text)
    if (text.trim() !== '' && Number.isFinite(v) && (empty || v !== cell.value.toDecimalPlaces(2).toNumber())) onSave(v)
    setText(null)
  }
  return (
    <span className="flex flex-col items-end gap-1">
      <input
        aria-label={label}
        autoFocus
        inputMode="decimal"
        className="h-6 w-14 rounded border border-slate-400 px-0.5 text-right text-[11px]"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setText(null)
        }}
      />
      {manual && (
        <Button
          size="sm"
          variant="ghost"
          onMouseDown={(e) => e.preventDefault()} // keep the input focused so blur does not save first
          onClick={() => {
            onReset()
            setText(null)
          }}
        >
          Reset
        </Button>
      )}
    </span>
  )
}
