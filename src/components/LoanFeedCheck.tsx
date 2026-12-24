import { format, parseISO } from 'date-fns'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Select } from '@/components/ui/field'
import { Money } from '@/components/ui/money'
import { today, useCardFeeds, useLinkLoanFeed, useSyncCards } from '@/lib/data'
import { compareLoanFeed } from '@/lib/finance'
import { loanLabel } from '@/lib/loan-statement'
import { formatMoney } from '@/lib/money'

const day = (d: string) => format(parseISO(d), 'd MMM yyyy')

interface Props {
  loans: { id: string; name: string; loan_number?: string | null; currency: string; opening_balance: number }[]
  ledger: { loan_id: string; date: string; principal: number; interest: number; fees: number }[]
}

/** Each loan's ledger set beside the servicer's balance, read through Lunch Flow. Matching a loan also lets its feed add lines to the ledger. */
export function LoanFeedCheck({ loans, ledger }: Props) {
  const feeds = useCardFeeds()
  const sync = useSyncCards()
  const link = useLinkLoanFeed()
  const list = feeds.data ?? []
  // Without its migration the table has no column to match loans in.
  const missing = Boolean(feeds.error) || list.some((f) => !('loan_id' in f))

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Check against the servicer</h2>
          <p className="text-xs text-slate-500">At each sync the feed adds interest and payments dated after the ledger's latest line, then the servicer's balance is read for comparison. A payment's split into interest and principal is estimated.</p>
        </div>
        {!missing && (
          <Button size="sm" variant="outline" disabled={sync.isPending || link.isPending} onClick={() => sync.mutate()}>
            {sync.isPending ? 'Checking…' : 'Check now'}
          </Button>
        )}
      </div>
      <ErrorNote error={sync.error ?? link.error} />
      {sync.data?.message && <p className="mt-2 text-sm text-amber-800">{sync.data.message}</p>}
      {missing ? (
        <p className="mt-3 text-sm text-slate-600">Not set up yet: run supabase/migrations/20260101000015_loan_feed_check.sql, then npm run connect.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100">
          {loans.map((loan) => {
            const feed = list.find((f) => f.loan_id === loan.id)
            const c = compareLoanFeed(loan, ledger, feed, today())
            const agrees = c.difference !== null && c.difference.abs().lt(0.01)
            const money = (v: { toNumber: () => number }) => <Money value={v.toNumber()} currency={loan.currency.trim()} />
            const figure = (label: string, value: ReactNode, sub: string) => (
              <div>
                <p className="text-xs text-slate-500">{label}</p>
                <p className="font-semibold tabular-nums">{value}</p>
                <p className="text-xs text-slate-500">{sub}</p>
              </div>
            )
            return (
              <li key={loan.id} aria-label={loanLabel(loan)} className="py-4 text-sm first:pt-1 last:pb-0">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{loanLabel(loan)}</p>
                  <Select
                    aria-label={`Lunch Flow account for ${loanLabel(loan)}`}
                    className="w-full sm:w-96"
                    value={feed?.id ?? ''}
                    disabled={link.isPending}
                    onChange={(e) => link.mutate({ loanId: loan.id, feedId: e.target.value || null })}
                  >
                    <option value="">Not checked</option>
                    {list
                      .filter((f) => !f.account_id && (!f.loan_id || f.loan_id === loan.id))
                      .map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                          {f.balance !== null ? ` · owes ${formatMoney(-f.balance, f.currency?.trim() || 'USD')}` : ''}
                        </option>
                      ))}
                  </Select>
                </div>
                {feed && (
                  <>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {figure('Ledger', money(c.ledger), c.ledgerTo ? `Lines to ${day(c.ledgerTo)}` : 'No lines yet')}
                      {figure('Servicer', c.feed ? money(c.feed) : '—', feed.balance_at ? `Read ${day(feed.balance_at.slice(0, 10))}` : 'Not read yet')}
                      {figure(
                        'Difference',
                        c.difference === null ? '—' : agrees ? 'None' : money(c.difference),
                        c.difference === null ? '' : agrees ? 'They agree' : c.difference.gt(0) ? 'Servicer shows more than the ledger' : 'Servicer shows less than the ledger',
                      )}
                    </div>
                    {c.staleSince && (
                      <p role="alert" className="mt-2 rounded-md bg-amber-50 p-2 text-amber-900">
                        The feed has no lines after {day(c.staleSince)}, so its balance may be out of date too. Check it on the servicer’s site.
                      </p>
                    )}
                  </>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
