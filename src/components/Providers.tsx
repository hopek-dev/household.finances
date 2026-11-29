import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EditableText } from '@/components/ui/editable'
import { ErrorNote } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useProviders, useRenameProvider, useSaveProviderList } from '@/lib/data'

/** The list the Provider dropdowns offer: add, rename (everywhere it is used) and remove unused names. */
export function Providers() {
  const providers = useProviders()
  const save = useSaveProviderList()
  const rename = useRenameProvider()
  const [name, setName] = useState('')
  const exists = providers.names.some((p) => p.toLowerCase() === name.trim().toLowerCase())

  return (
    <Card className="text-sm">
      <details>
        <summary className="cursor-pointer font-semibold">Providers ({providers.names.length})</summary>
        <ul className="my-3 flex flex-col gap-1">
          {providers.names.length === 0 && <li className="text-slate-500">No providers yet.</li>}
          {providers.names.map((p) => {
            const used = providers.uses.get(p) ?? 0
            return (
              <li key={p} className="flex items-center gap-2">
                <EditableText
                  label={`Rename ${p}`}
                  value={p}
                  className="w-56"
                  onSave={(v) => v !== '' && !providers.names.includes(v) && rename.mutate({ from: p, to: v, list: providers.names })}
                />
                <span className="w-32 text-xs text-slate-500">{used === 0 ? 'not used' : `used by ${used} account${used === 1 ? '' : 's'}`}</span>
                <Button size="sm" variant="ghost" disabled={used > 0 || save.isPending} aria-label={`Remove ${p}`} onClick={() => save.mutate(providers.names.filter((x) => x !== p))}>
                  Remove
                </Button>
              </li>
            )
          })}
        </ul>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim() === '' || exists) return
            save.mutate([...providers.names, name.trim()], { onSuccess: () => setName('') })
          }}
        >
          <Input aria-label="New provider" className="w-56" placeholder="e.g. Aviva" value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" size="sm" disabled={name.trim() === '' || exists || save.isPending}>
            Add provider
          </Button>
        </form>
        <ErrorNote error={save.error ?? rename.error} />
      </details>
    </Card>
  )
}
