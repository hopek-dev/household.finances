import { useState } from 'react'
import { formatDistanceToNow } from 'date-fns'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { useAccounts, useCardFeeds, useLinkCard, useSyncCards, type CardLink, type CardSyncResult } from '@/lib/data'

type Feed = NonNullable<ReturnType<typeof useCardFeeds>['data']>[number]
type Account = NonNullable<ReturnType<typeof useAccounts>['data']>[number]
const OWNERS = ['Hope', 'Vanessa', 'Joint'] as const

function SyncSummary({ result }: { result: CardSyncResult }) {
  return (
    <div className="mt-2 text-sm" role="status">
      {result.cards.map((c) => (
        <p key={c.name}>
          <strong>{c.name}</strong>:{' '}
          {c.message ?? (c.linked ? `${c.added} new${c.matched > 0 ? `, ${c.matched} already held from a statement` : ''}` : 'choose an account below to start')}
        </p>
      ))}
      {result.message && <p className="text-amber-800">{result.message}</p>}
      {result.cards.length === 0 && !result.message && <p>Lunch Flow returned no cards. Check the API destination’s Account Access.</p>}
    </div>
  )
}

function FeedRow({ feed, accounts, taken, link }: { feed: Feed; accounts: Account[]; taken: Set<string>; link: ReturnType<typeof useLinkCard> }) {
  const linked = accounts.find((a) => a.id === feed.account_id)
  const [target, setTarget] = useState<string | null>(null)
  const [owner, setOwner] = useState<CardLink['owner'] | ''>('')
  const chosen = target ?? feed.account_id ?? ''
  const account = accounts.find((a) => a.id === chosen)
  const chosenOwner = owner || account?.owner || ''
  const changed = chosen !== (feed.account_id ?? '') || (account !== undefined && chosenOwner !== account.owner)
  const choices = accounts.filter((a) => a.is_active && a.type === 'liability' && (a.source === 'manual' || a.source === 'lunchflow') && (a.id === feed.account_id || !taken.has(a.id)))
  const stopping = chosen === '' && feed.account_id !== null
  const busy = link.isPending && link.variables?.feedId === feed.id

  return (
    <li aria-label={feed.name} className="border-t border-slate-100 py-3 first:border-t-0 first:pt-0 last:pb-0">
      <p className="font-medium">{feed.name}</p>
      <p className="mb-2 text-xs text-slate-500">
        {feed.institution}
        {feed.status && feed.status !== 'ACTIVE' && <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-red-900">{feed.status === 'GONE' ? 'No longer in Lunch Flow' : `${feed.status}: renew in Lunch Flow`}</span>}
        <span className="ml-2">
          {!linked ? 'Not syncing yet' : feed.last_synced_at ? `Synced to ${linked.name} ${formatDistanceToNow(new Date(feed.last_synced_at), { addSuffix: true })}` : `Linked to ${linked.name}, not synced yet`}
        </span>
      </p>
      <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
        <Field label="Account">
          <Select aria-label={`Account for ${feed.name}`} value={chosen} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Don’t sync this card</option>
            <option value="new">Create a new card account</option>
            {choices.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Owner">
          <Select aria-label={`Owner of ${feed.name}`} value={chosenOwner} disabled={chosen === ''} onChange={(e) => setOwner(e.target.value as CardLink['owner'])}>
            <option value="">Choose…</option>
            {OWNERS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Button
          disabled={!changed || link.isPending || (!stopping && chosenOwner === '')}
          onClick={() =>
            link.mutate(
              { feedId: feed.id, target: chosen || null, name: account?.name ?? feed.name, currency: feed.currency?.trim() || 'GBP', owner: (chosenOwner || 'Joint') as CardLink['owner'] },
              { onSuccess: () => (setTarget(null), setOwner('')) },
            )
          }
        >
          {busy ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </li>
  )
}

/** Cards brought in through Lunch Flow: sync them, and choose which account each one feeds. */
export function CardFeeds() {
  const feeds = useCardFeeds()
  const accounts = useAccounts()
  const sync = useSyncCards()
  const link = useLinkCard()
  const error = feeds.error ?? accounts.error
  if (error) return <ErrorNote error={error} />
  if (!feeds.data || !accounts.data) return <p>Loading…</p>
  // Accounts matched to a loan are handled on the Student Loans page.
  const cards = feeds.data.filter((f) => !f.loan_id)
  const taken = new Set(feeds.data.map((f) => f.account_id).filter((x): x is string => x !== null))
  const result = link.data ?? sync.data

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-semibold">Cards through Lunch Flow</h2>
          <Button onClick={() => (link.reset(), sync.mutate())} disabled={sync.isPending || link.isPending}>
            {sync.isPending ? 'Syncing…' : 'Sync cards now'}
          </Button>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Cards also sync every six hours. Categorisation rules apply to them as they do to Monzo, and payments to the card are marked as transfers.
        </p>
        <ErrorNote error={sync.error ?? link.error} />
        {result && <SyncSummary result={result} />}
      </Card>
      <Card>
        {cards.length === 0 ? (
          <p className="text-sm text-slate-500">No cards yet. Press “Sync cards now” to find them.</p>
        ) : (
          <ul>
            {cards.map((f) => (
              <FeedRow key={f.id} feed={f} accounts={accounts.data!} taken={taken} link={link} />
            ))}
          </ul>
        )}
      </Card>
      <Card className="text-sm text-slate-600">
        <p>
          Lunch Flow only reaches back about three months. Add earlier months once on the Statements page, against the same account: lines the sync already holds are skipped.
        </p>
        <p className="mt-1">UK bank access expires every 90 days. Renew it in Lunch Flow, or new transactions stop arriving. Match loan accounts on the Student Loans page, not here.</p>
      </Card>
    </>
  )
}
