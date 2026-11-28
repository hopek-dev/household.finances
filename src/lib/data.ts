import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { supabase } from '@/lib/supabase/client'
import type { Database } from '@/types/database'
import { categorise, currentRates, type AccountRow, type RateRow, type RuleRow, type SnapshotRow } from '@/lib/finance'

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

// ------------------------------------------------------------------ categories, rules, transactions
export const useCategories = () =>
  useQuery({
    queryKey: ['categories'],
    queryFn: async () => unwrap(await supabase.from('categories').select('*').order('sort_order')),
  })

export const useRules = () =>
  useQuery({
    queryKey: ['rules'],
    queryFn: async () => unwrap(await supabase.from('category_rules').select('*').order('priority').order('created_at')),
  })

export interface TxnFilter {
  from?: string
  to?: string
  accountId?: string
  /** a category id, 'none' for uncategorised, or 'transfer' */
  category?: string
  search?: string
}

const TXN_LIMIT = 500

export const useTransactions = (f: TxnFilter) =>
  useQuery({
    queryKey: ['transactions', f],
    queryFn: async () => {
      let q = supabase.from('transactions').select('*').order('date', { ascending: false }).order('created_at', { ascending: false }).limit(TXN_LIMIT)
      if (f.from) q = q.gte('date', f.from)
      if (f.to) q = q.lte('date', f.to)
      if (f.accountId) q = q.eq('account_id', f.accountId)
      if (f.category === 'none') q = q.is('category_id', null).eq('is_transfer', false)
      else if (f.category === 'transfer') q = q.eq('is_transfer', true)
      else if (f.category) q = q.eq('category_id', f.category)
      if (f.search?.trim()) q = q.ilike('description', `%${f.search.trim().replace(/[%_\\]/g, (c) => '\\' + c)}%`)
      return { rows: unwrap(await q), limit: TXN_LIMIT }
    },
  })

/** Every transaction in a date range that counts toward the budget (used by the Budget screen). */
export const useBudgetTransactions = (from: string, to: string) =>
  useQuery({
    queryKey: ['budget-transactions', from, to],
    queryFn: async () => {
      const rows: { date: string; amount: number; category_id: string | null; is_transfer: boolean }[] = []
      // Pages of 1000 rows (the API's default cap) until exhausted.
      for (let offset = 0; ; offset += 1000) {
        const page = unwrap(
          await supabase.from('transactions').select('date, amount, category_id, is_transfer').gte('date', from).lte('date', to).order('date').range(offset, offset + 999),
        )
        rows.push(...page)
        if (page.length < 1000) break
      }
      return rows
    },
  })

export const useBudgetPlans = (year: number) =>
  useQuery({
    queryKey: ['budget-plans', year],
    queryFn: async () => unwrap(await supabase.from('budget_plans').select('category_id, plan_annual').eq('budget_year', year)),
  })

export const useOverrides = (from: string, to: string) =>
  useQuery({
    queryKey: ['overrides', from, to],
    queryFn: async () => unwrap(await supabase.from('monthly_actual_overrides').select('id, month, category_id, amount, notes').gte('month', from).lte('month', to)),
  })

export const useSetTxnCategory = () =>
  useInvalidating<{ id: string; category_id: string | null; is_transfer: boolean }>(['transactions', 'budget-transactions'], async ({ id, ...v }) =>
    unwrap(await supabase.from('transactions').update(v).eq('id', id).select().single()),
  )

export const useAddRule = () =>
  useInvalidating<Tables['category_rules']['Insert']>(['rules'], async (r) => unwrap(await supabase.from('category_rules').insert(r).select().single()))

export const useUpdateRule = () =>
  useInvalidating<{ id: string; is_suggestion: boolean }>(['rules'], async ({ id, ...v }) =>
    unwrap(await supabase.from('category_rules').update(v).eq('id', id).select().single()),
  )

export const useDeleteRule = () =>
  useInvalidating<string>(['rules'], async (id) => unwrap(await supabase.from('category_rules').delete().eq('id', id).select().single()))

export const useDeleteOverride = () =>
  useInvalidating<string>(['overrides', 'budget-transactions'], async (id) => unwrap(await supabase.from('monthly_actual_overrides').delete().eq('id', id).select().single()))

/** Assigns categories to many transactions at once, one update per distinct (category, transfer) outcome. */
export const useBulkCategorise = () =>
  useInvalidating<{ ids: string[]; category_id: string | null; is_transfer: boolean }[]>(['transactions', 'budget-transactions'], async (groups) => {
    for (const g of groups) {
      for (let i = 0; i < g.ids.length; i += 200) {
        unwrap(await supabase.from('transactions').update({ category_id: g.category_id, is_transfer: g.is_transfer }).in('id', g.ids.slice(i, i + 200)).select('id'))
      }
    }
  })

// --------------------------------------------------------------------------------------- Monzo
/** Starts the Monzo OAuth flow for the signed-in person and sends the browser to Monzo. */
export const useConnectMonzo = () =>
  useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ url: string }>('monzo-oauth', { body: {} })
      if (error || !data?.url) throw new Error(error?.message ?? 'Could not start the Monzo connection')
      window.location.assign(data.url)
    },
  })

export const useSyncMonzo = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ results: (SyncOutcome & { accounts?: number; transactions?: number })[] }>('monzo-sync', { body: {} })
      if (error) throw new Error(error.message)
      return data?.results ?? []
    },
    onSettled: () =>
      Promise.all(['connections', 'accounts', 'snapshots', 'transactions', 'budget-transactions'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

/** Runs the approved rules over every uncategorised, non-transfer transaction. Returns how many were categorised. */
export const useApplyRules = () => {
  const bulk = useBulkCategorise()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (rules: RuleRow[]) => {
      const pending: { id: string; description: string | null; merchant: string | null; monzo_category: string | null }[] = []
      for (let offset = 0; ; offset += 1000) {
        const page = unwrap(
          await supabase
            .from('transactions')
            .select('id, description, merchant, monzo_category')
            .is('category_id', null)
            .eq('is_transfer', false)
            .order('date')
            .range(offset, offset + 999),
        )
        pending.push(...page)
        if (page.length < 1000) break
      }
      const groups = new Map<string, { ids: string[]; category_id: string | null; is_transfer: boolean }>()
      for (const t of pending) {
        const r = categorise(t, rules)
        if (!r.category_id && !r.is_transfer) continue
        const key = `${r.category_id}|${r.is_transfer}`
        const g = groups.get(key) ?? { ids: [], category_id: r.category_id, is_transfer: r.is_transfer }
        g.ids.push(t.id)
        groups.set(key, g)
      }
      await bulk.mutateAsync([...groups.values()])
      return [...groups.values()].reduce((a, g) => a + g.ids.length, 0)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['transactions'] }),
  })
}
