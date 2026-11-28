import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database'
import { currentRates, type AccountRow, type RateRow, type SnapshotRow } from '@/lib/finance'

type Tables = Database['public']['Tables']
export type AccountInsert = Tables['accounts']['Insert']

export const today = () => format(new Date(), 'yyyy-MM-dd')

function unwrap<T>(res: { data: T | null; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data as T
}

export const useAccounts = () =>
  useQuery({
    queryKey: ['accounts'],
    queryFn: async () =>
      unwrap(await supabase.from('accounts').select('*').order('owner').order('name')) as (AccountRow & Tables['accounts']['Row'])[],
  })

export const useSnapshots = () =>
  useQuery({
    queryKey: ['snapshots'],
    queryFn: async () =>
      unwrap(await supabase.from('balance_snapshots').select('account_id, as_of_date, native_value').order('as_of_date', { ascending: false })) as SnapshotRow[],
  })

export const useFxRows = () =>
  useQuery({
    queryKey: ['fx'],
    queryFn: async () =>
      unwrap(await supabase.from('fx_rates').select('id, currency, rate_to_gbp, as_of, source, is_override').order('as_of', { ascending: false })),
  })

export function useRates() {
  const q = useFxRows()
  const rows = (q.data ?? []) as (RateRow & { id: string; source: string })[]
  return { ...q, rates: currentRates(rows) }
}

/** Latest assumption value effective on or before today. */
export const useAssumptions = () =>
  useQuery({
    queryKey: ['assumptions'],
    queryFn: async () => {
      const rows = unwrap(await supabase.from('assumptions').select('*').lte('effective_from', today()).order('effective_from', { ascending: false }))
      const latest = new Map<string, (typeof rows)[number]>()
      for (const r of rows) if (!latest.has(r.key)) latest.set(r.key, r)
      return latest
    },
  })

function useInvalidating<TVars>(keys: string[], fn: (v: TVars) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all(keys.map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

export const useAddAccount = () =>
  useInvalidating<AccountInsert>(['accounts'], async (a) => unwrap(await supabase.from('accounts').insert(a).select().single()))

export const useSetAccountActive = () =>
  useInvalidating<{ id: string; is_active: boolean }>(['accounts'], async ({ id, is_active }) =>
    unwrap(await supabase.from('accounts').update({ is_active }).eq('id', id).select().single()),
  )

/** Records a balance for the day, converted at the rate in force. Replaces an existing snapshot for that day. */
export const useRecordBalance = () =>
  useInvalidating<{ account_id: string; native_value: number; fx_rate_to_gbp: number; as_of_date?: string }>(['snapshots'], async (v) =>
    unwrap(
      await supabase
        .from('balance_snapshots')
        .upsert({ ...v, as_of_date: v.as_of_date ?? today(), source: 'manual' }, { onConflict: 'account_id,as_of_date' })
        .select()
        .single(),
    ),
  )

export const useSaveFx = () =>
  useInvalidating<{ currency: string; rate_to_gbp: number; as_of: string; is_override: boolean }>(['fx'], async (v) =>
    unwrap(await supabase.from('fx_rates').upsert({ ...v, source: 'manual' }, { onConflict: 'household_id,currency,as_of' }).select().single()),
  )

export const useDeleteFx = () =>
  useInvalidating<string>(['fx'], async (id) => unwrap(await supabase.from('fx_rates').delete().eq('id', id).select().single()))

export const useConnections = () =>
  useQuery({
    queryKey: ['connections'],
    // Explicit columns: the Vault secret ids are not readable by the browser, so `select *` would be refused.
    queryFn: async () =>
      unwrap(
        await supabase
          .from('connections')
          .select('id, provider, label, owner, environment, account_id, status, last_synced_at, last_error')
          .order('label'),
      ),
  })

export const usePositions = () =>
  useQuery({
    queryKey: ['positions'],
    queryFn: async () => unwrap(await supabase.from('positions').select('*').order('current_value', { ascending: false })),
  })

export interface SyncOutcome {
  connection: string
  status: 'ok' | 'partial' | 'error'
  positions?: number
  message?: string
}

/** Runs the Trading 212 sync for this household. The Edge Function reads the credentials; the browser never sees them. */
export const useSyncT212 = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ results: SyncOutcome[] }>('t212-sync', { body: {} })
      if (error) throw new Error(error.message)
      return data?.results ?? []
    },
    onSettled: () => Promise.all(['connections', 'positions', 'snapshots', 'accounts'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}
