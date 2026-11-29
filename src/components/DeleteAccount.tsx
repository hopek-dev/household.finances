import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { ErrorNote } from '@/components/ui/field'
import { useAccountContents, useDeleteAccount } from '@/lib/data'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** Deleting is permanent, so it first says exactly what goes with the account and offers archiving instead. */
export function DeleteAccount({ id, name, source }: { id: string; name: string; source?: string | undefined }) {
  const [asking, setAsking] = useState(false)
  const contents = useAccountContents(asking ? id : null)
  const remove = useDeleteAccount()

  const open = (
    <Button size="sm" variant="ghost" className="text-red-700 hover:bg-red-50" aria-label={`Delete ${name}`} onClick={() => setAsking(true)}>
      Delete
    </Button>
  )
  if (!asking) return open
  return (
    <>
      {open}
      <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-900/40 p-4" onKeyDown={(e) => e.key === 'Escape' && setAsking(false)}>
        <div role="alertdialog" aria-modal="true" aria-label={`Delete ${name}?`} className="w-full max-w-sm rounded-2xl bg-white p-5 text-left text-sm whitespace-normal text-slate-800 shadow-2xl">
          <p className="text-base font-semibold">Delete “{name}” for good?</p>
          <p className="mt-1">
            {contents.data
              ? `This also deletes its ${plural(contents.data.balances, 'recorded balance')}, ${plural(contents.data.transactions, 'transaction')}, and any pension settings, planned sale and statement history. It cannot be undone.`
              : 'Checking what is attached…'}
          </p>
          {source === 'lunchflow' && <p className="mt-1">A card is linked to it through Lunch Flow, which would be left without an account. Archiving is usually better.</p>}
          {(source === 'monzo' || source === 'trading212') && (
            <p className="mt-1">It is linked to {source === 'monzo' ? 'Monzo, so the next sync may create it again' : 'Trading 212, whose connection would be left without an account'}. Archiving is usually better.</p>
          )}
          <ErrorNote error={contents.error ?? remove.error} />
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button size="sm" className="bg-red-600 hover:bg-red-700" disabled={!contents.data || remove.isPending} onClick={() => remove.mutate(id)}>
              Delete permanently
            </Button>
            <Button size="sm" variant="outline" autoFocus onClick={() => setAsking(false)}>
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
