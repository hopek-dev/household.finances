import { useState } from 'react'
import { Card } from '@/components/ui/card'
import { ErrorNote } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useUpdateLoanNumber } from '@/lib/data'

/** The loans with their servicer loan numbers; the number can be typed in or corrected here. */
export function LoanNumbers({ loans }: { loans: { id: string; name: string; loan_number?: string | null }[] }) {
  const update = useUpdateLoanNumber()
  const [draft, setDraft] = useState<Record<string, string>>({})
  const save = (id: string, current: string | null | undefined) => {
    const v = (draft[id] ?? current ?? '').trim()
    if (v !== (current ?? '')) update.mutate({ id, loan_number: v === '' ? null : v })
  }
  return (
    <Card>
      <h2 className="mb-3 text-base font-semibold">Loans</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {loans.map((l) => (
          <li key={l.id} className="flex flex-col gap-1 text-sm">
            <span className="font-medium">{l.name}</span>
            <label className="flex items-center gap-2">
              <span className="text-slate-600">Loan number</span>
              <Input
                aria-label={`${l.name} loan number`}
                className="w-48 tabular-nums"
                inputMode="numeric"
                value={draft[l.id] ?? l.loan_number ?? ''}
                placeholder="not set"
                onChange={(e) => setDraft({ ...draft, [l.id]: e.target.value })}
                onBlur={() => save(l.id, l.loan_number)}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
            </label>
          </li>
        ))}
      </ul>
      <ErrorNote error={update.error} />
    </Card>
  )
}
