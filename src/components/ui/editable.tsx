import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

/**
 * A number the user can edit in place. Shows a Save button only once the value differs and is a valid number;
 * `percent` shows and edits a fraction as a percentage (0.05 <-> 5).
 */
export function EditableNumber({
  label,
  value,
  onSave,
  percent = false,
  disabled = false,
  className = 'w-28',
}: {
  label: string
  value: number
  onSave: (v: number) => void
  percent?: boolean
  disabled?: boolean
  className?: string
}) {
  const shown = (percent ? Math.round(value * 1e6) / 1e4 : value).toString()
  const [text, setText] = useState(shown)
  const [base, setBase] = useState(shown)
  if (base !== shown) {
    // The stored value changed underneath us (after a save or refetch): show it.
    setBase(shown)
    setText(shown)
  }
  const parsed = Number(text)
  const valid = text.trim() !== '' && Number.isFinite(parsed)
  const dirty = text.trim() !== shown
  const commit = () => {
    if (valid && dirty) onSave(percent ? Math.round(parsed * 1e4) / 1e6 : parsed)
  }
  return (
    <span className="inline-flex items-center gap-1">
      <Input
        aria-label={label}
        className={`h-8 ${className}`}
        inputMode="decimal"
        disabled={disabled}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      {percent && <span className="text-sm text-slate-500">%</span>}
      {dirty && (
        <Button size="sm" disabled={!valid || disabled} onClick={commit}>
          Save
        </Button>
      )}
    </span>
  )
}

/** A date the user can edit in place; Save appears once it differs. */
export function EditableDate({ label, value, onSave }: { label: string; value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value)
  const [base, setBase] = useState(value)
  if (base !== value) {
    setBase(value)
    setText(value)
  }
  const dirty = text !== value
  return (
    <span className="inline-flex items-center gap-1">
      <Input aria-label={label} type="date" className="h-8 w-40" value={text} onChange={(e) => setText(e.target.value)} />
      {dirty && (
        <Button size="sm" disabled={text === ''} onClick={() => onSave(text)}>
          Save
        </Button>
      )}
    </span>
  )
}

/** Text the user can edit in place; saves on Enter or on leaving the box. */
export function EditableText({ label, value, onSave, className = 'w-40' }: { label: string; value: string; onSave: (v: string) => void; className?: string }) {
  const [text, setText] = useState(value)
  const [base, setBase] = useState(value)
  if (base !== value) {
    setBase(value)
    setText(value)
  }
  const commit = () => {
    if (text.trim() !== value) onSave(text.trim())
  }
  return <Input aria-label={label} className={`h-8 ${className}`} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} />
}
