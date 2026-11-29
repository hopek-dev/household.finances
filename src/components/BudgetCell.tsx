import { useState } from 'react'
import type Decimal from 'decimal.js'
import { Button } from '@/components/ui/button'
import { Whole } from '@/components/ui/money'
import type { OutlookCell } from '@/lib/finance'

/**
 * One category-month. Click to type a value over it: an actual for a finished month, otherwise a forecast.
 * Automatic figures are black and hand-typed ones (`manual`) blue; a typed one can be reset to the automatic figure.
 */
export function BudgetCell({
  label,
  cell,
  empty,
  manual,
  soFar,
  hideForecast = false,
  readOnly = false,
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
  /** Hand-typed figures are switched off. */
  readOnly?: boolean
  onSave: (v: number) => void
  onReset: () => void
}) {
  const [text, setText] = useState<string | null>(null)
  const actual = cell.source === 'actual'
  const colour = manual ? 'text-blue-700' : 'text-slate-900'

  if (text === null) {
    return (
      <button
        type="button"
        aria-label={`${label}: edit`}
        disabled={readOnly}
        title={soFar ? `Month not finished: ${soFar.toFixed(2)} so far, ${manual ? 'typed' : 'calculated'} forecast ${cell.value.toFixed(2)}` : manual ? 'Typed by hand' : actual ? 'From transactions' : 'Calculated forecast'}
        className={`w-full rounded px-0.5 py-0.5 text-right leading-tight enabled:hover:ring-1 enabled:hover:ring-slate-400 ${colour} ${actual ? '' : 'italic'}`}
        onClick={() => setText(empty ? '' : String(cell.value.toDecimalPlaces(2).toNumber()))}
      >
        {empty ? (
          <span className="text-slate-400">–</span>
        ) : soFar ? (
          <>
            <span className="block font-medium not-italic text-slate-900">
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

/** A budget figure: blue when typed by hand, black when linked from another page. Click to type over it. */
export function PlanCell({
  label,
  value,
  disabled,
  manual,
  onSave,
  onReset,
}: {
  label: string
  value: number
  disabled: boolean
  manual: boolean
  onSave: (v: number) => void
  /** Goes back to the linked figure. */
  onReset?: (() => void) | undefined
}) {
  const [text, setText] = useState<string | null>(null)
  const shown = Math.round(value * 100) / 100

  if (text === null) {
    return (
      <button
        type="button"
        aria-label={`${label}: edit`}
        title={manual ? 'Budget typed by hand' : 'Budget worked out from the Income & tax page or the loan settings'}
        disabled={disabled}
        className={`w-full rounded px-0.5 py-0.5 text-right hover:ring-1 hover:ring-slate-400 ${manual ? 'text-blue-700' : 'text-slate-900'}`}
        onClick={() => setText(String(shown))}
      >
        <Whole value={value} />
      </button>
    )
  }
  const commit = () => {
    const v = Number(text)
    if (text.trim() !== '' && Number.isFinite(v) && v >= 0 && v !== shown) onSave(v)
    setText(null)
  }
  return (
    <span className="flex flex-col items-end gap-1">
      <input
        aria-label={label}
        autoFocus
        inputMode="decimal"
        className="h-6 w-16 rounded border border-slate-400 px-0.5 text-right text-[11px]"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setText(null)
        }}
      />
      {onReset && (
        <Button
          size="sm"
          variant="ghost"
          onMouseDown={(e) => e.preventDefault()}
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
