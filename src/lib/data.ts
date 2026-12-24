import { withFriendlyNames } from '../../supabase/functions/_shared/monzoProfiles'
import type { MatchRow } from '../../supabase/functions/_shared/cardMatch'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { supabase } from '@/lib/supabase/client'
import type { Database, Json } from '@/types/database'
import { storedKey } from '@/lib/loan-statement'
import { HISTORY_START, type HistoryTxn, categorise, currentRates, type AccountRow, type RateRow, type RuleRow, type SnapshotRow, valueAccounts, valuePlannedSales, withLedgerBalances, apiOnlyBalances, currentAssumptions, linkedBudget, parseBudgetOverrides, parseFrozen, thawLinked, type FrozenYear, type MonthlyAmounts } from '@/lib/finance'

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
      withFriendlyNames(unwrap(await supabase.from('accounts').select('*').order('owner').order('name')) as (AccountRow & Tables['accounts']['Row'])[]),
  })

const useTypedSnapshots = () =>
  useQuery({
    queryKey: ['snapshots'],
    queryFn: async () =>
      unwrap(await supabase.from('balance_snapshots').select('account_id, as_of_date, native_value, source').order('as_of_date', { ascending: false })) as SnapshotRow[],
  })

/**
 * The latest balances every page values accounts from. Accounts that hold loans take their balance from the loan
 * ledger, so it is entered once (statements on the Student Loans page).
 */
export function useSnapshots() {
  const typed = useTypedSnapshots()
  const loans = useLoans()
  const txns = useLoanTransactions()
  const accounts = useAccounts()
  const ready = typed.data && loans.data && txns.data && accounts.data
  const derived = ready ? withLedgerBalances(apiOnlyBalances(typed.data!, accounts.data!), loans.data!, txns.data!) : null
  return {
    data: derived?.snapshots,
    fromLedger: derived?.fromLedger ?? new Set<string>(),
    isLoading: typed.isLoading || loans.isLoading || txns.isLoading || accounts.isLoading,
    error: typed.error ?? loans.error ?? txns.error ?? accounts.error,
  }
}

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

export interface NewPension {
  name: string
  owner: 'Hope' | 'Vanessa'
  provider: string | null
  currency: string
  value: number
  fx_rate_to_gbp: number
  your_monthly: number
  employer_monthly: number
  years_to_retirement: number
}

/** A pension is an account, today's balance and a pot. If a later step fails the account is removed again. */
export const useAddPension = () =>
  useInvalidating<NewPension>(['accounts', 'snapshots', 'pensions'], async (p) => {
    const { data: account, error } = await supabase.from('accounts').insert({ name: p.name, owner: p.owner, type: 'pension', currency: p.currency, provider: p.provider, source: 'manual' }).select('id').single()
    if (error) throw new Error(error.message)
    try {
      unwrap(await supabase.from('balance_snapshots').insert({ account_id: account.id, as_of_date: today(), native_value: p.value, fx_rate_to_gbp: p.fx_rate_to_gbp, source: 'manual' }).select('id'))
      return unwrap(
        await supabase
          .from('pension_pots')
          .insert({ account_id: account.id, owner: p.owner, provider: p.provider, your_monthly: p.your_monthly, employer_monthly: p.employer_monthly, years_to_retirement: p.years_to_retirement })
          .select('id'),
      )
    } catch (e) {
      await supabase.from('accounts').delete().eq('id', account.id)
      throw e
    }
  })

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

/** Corrects one stored rate in place. A hand-edited rate is marked as manual. */
export const useUpdateFx = () =>
  useInvalidating<{ id: string; rate_to_gbp?: number; as_of?: string; is_override?: boolean }>(['fx'], async ({ id, ...v }) =>
    unwrap(await supabase.from('fx_rates').update({ ...v, source: 'manual' }).eq('id', id).select().single()),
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
/** Every category, including removed ones (for managing them). */
export const useAllCategories = () =>
  useQuery({
    queryKey: ['categories'],
    queryFn: async () => unwrap(await supabase.from('categories').select('*').order('sort_order')),
  })

/** The categories in use. */
export const useCategories = () =>
  useQuery({
    queryKey: ['categories'],
    queryFn: async () => unwrap(await supabase.from('categories').select('*').order('sort_order')),
    select: (rows) => rows.filter((c) => c.is_active),
  })

const CATEGORY_DEPENDENTS = ['categories', 'rules', 'transactions', 'budget-transactions', 'budget-plans', 'budget-plan-lines']

export type CategoryGroup = 'required' | 'discretionary' | 'savings' | 'investments' | 'capital'
type CategoryColumns = { name?: string; kind?: 'income' | 'expense'; group?: CategoryGroup | null; sort_order?: number; is_active?: boolean }

export const useAddCategory = () =>
  useInvalidating<{ name: string; kind: 'income' | 'expense'; group: CategoryGroup | null; sort_order: number }>(CATEGORY_DEPENDENTS, async (v) =>
    unwrap(await supabase.from('categories').insert(v).select('id')),
  )

export const useUpdateCategory = () =>
  useInvalidating<{ id: string } & CategoryColumns>(CATEGORY_DEPENDENTS, async ({ id, ...v }) => unwrap(await supabase.from('categories').update(v).eq('id', id).select('id')))

/**
 * Removes a category from use. Its transactions and rules move to `moveTo`, or become uncategorised (the rules are
 * deleted, as they would have nowhere to point). Budget amounts stay stored for a restore.
 */
export const useRemoveCategory = () =>
  useInvalidating<{ id: string; moveTo: string | null }>(CATEGORY_DEPENDENTS, async ({ id, moveTo }) => {
    unwrap(await supabase.from('transactions').update({ category_id: moveTo }).eq('category_id', id).select('id'))
    if (moveTo) unwrap(await supabase.from('category_rules').update({ category_id: moveTo }).eq('category_id', id).select('id'))
    else unwrap(await supabase.from('category_rules').delete().eq('category_id', id).select('id'))
    return unwrap(await supabase.from('categories').update({ is_active: false }).eq('id', id).select('id'))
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

/**
 * Every transaction matching the filters, so that totals are complete. `limit` is how many of them the list shows.
 */
export const useTransactions = (f: TxnFilter) =>
  useQuery({
    queryKey: ['transactions', f],
    queryFn: async () => {
      const term = f.search?.trim().replace(/[,()"%_\\*]/g, ' ').trim()
      const page = async (offset: number) => {
        let q = supabase.from('transactions').select('*').order('date', { ascending: false }).order('created_at', { ascending: false }).order('id')
        q = q.gte('date', f.from && f.from > HISTORY_START ? f.from : HISTORY_START)
        if (f.to) q = q.lte('date', f.to)
        if (f.accountId) q = q.eq('account_id', f.accountId)
        if (f.category === 'none') q = q.is('category_id', null).eq('is_transfer', false)
        else if (f.category === 'transfer') q = q.eq('is_transfer', true)
        else if (f.category) q = q.eq('category_id', f.category)
        // Search the shop name and note as well as the bank's description.
        if (term) q = q.or(['description', 'merchant_name', 'monzo_notes'].map((column) => `${column}.ilike.*${term}*`).join(','))
        return unwrap(await q.range(offset, offset + 999))
      }
      const rows = await page(0)
      for (let offset = 1000, got = rows.length; got === 1000; offset += 1000) {
        const next = await page(offset)
        got = next.length
        rows.push(...next)
      }
      return { rows, limit: TXN_LIMIT }
    },
  })

/** Every transaction in a date range that counts toward the budget (used by the Budget screen). */
export const useBudgetTransactions = (from: string, to: string) =>
  useQuery({
    queryKey: ['budget-transactions', from, to],
    queryFn: async () => {
      const rows: { date: string; amount: number; currency: string; category_id: string | null; is_transfer: boolean }[] = []
      // Pages of 1000 rows (the API's default cap) until exhausted.
      for (let offset = 0; ; offset += 1000) {
        const page = unwrap(
          await supabase.from('transactions').select('date, amount, currency, category_id, is_transfer').gte('date', from > HISTORY_START ? from : HISTORY_START).lte('date', to).order('date').range(offset, offset + 999),
        )
        rows.push(...page)
        if (page.length < 1000) break
      }
      return rows
    },
  })

/** The plan for a year; a year without one of its own carries the latest earlier plan forward (`budget_year` says which). */
async function budgetPlanFor(year: number) {
  const rows = unwrap(await supabase.from('budget_plans').select('category_id, plan_annual, budget_year').lte('budget_year', year))
  const latest = rows.reduce((a, r) => Math.max(a, r.budget_year), 0)
  return rows.filter((r) => r.budget_year === latest)
}

export const useBudgetPlans = (year: number) => useQuery({ queryKey: ['budget-plans', year], queryFn: () => budgetPlanFor(year) })

/** Saves budget figures for a year. Pass every line when the year has none of its own yet, so none is lost. */
export const useSaveBudgetPlans = () =>
  useInvalidating<{ budget_year: number; category_id: string; plan_annual: number }[]>(['budget-plans', 'budget-plan-lines'], async (rows) =>
    unwrap(await supabase.from('budget_plans').upsert(rows, { onConflict: 'household_id,budget_year,category_id' }).select('id')),
  )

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

export const useAddRules = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (rows: Tables['category_rules']['Insert'][]) => unwrap(await supabase.from('category_rules').insert(rows).select()) as RuleRow[],
    onSuccess: () => qc.invalidateQueries({ queryKey: ['rules'] }),
  })
}

/** Every transaction, categorised or not: what rule suggestions are worked out from. */
export const useRuleHistory = () =>
  useQuery({
    queryKey: ['transactions', 'rule-history'],
    queryFn: async () => {
      const rows: HistoryTxn[] = []
      for (let offset = 0; ; offset += 1000) {
        const page = unwrap(
          await supabase.from('transactions').select('*').gte('date', HISTORY_START).order('date', { ascending: false }).order('id').range(offset, offset + 999),
        )
        rows.push(...page)
        if (page.length < 1000) break
      }
      return rows
    },
  })

export const useUpdateRule = () =>
  useInvalidating<{ id: string; is_suggestion: boolean }>(['rules'], async ({ id, ...v }) =>
    unwrap(await supabase.from('category_rules').update(v).eq('id', id).select().single()),
  )

export const useDeleteRule = () =>
  useInvalidating<string>(['rules'], async (id) => unwrap(await supabase.from('category_rules').delete().eq('id', id).select().single()))

/** A hand-typed actual for one category and month; it replaces the transaction total. */
export const useSetOverride = () =>
  useInvalidating<{ month: string; category_id: string; amount: number }>(['overrides'], async (v) =>
    unwrap(await supabase.from('monthly_actual_overrides').upsert({ ...v, notes: 'Typed on the Budget page' }, { onConflict: 'household_id,month,category_id' }).select().single()),
  )

export const useDeleteOverride = () =>
  useInvalidating<string>(['overrides', 'budget-transactions'], async (id) => unwrap(await supabase.from('monthly_actual_overrides').delete().eq('id', id).select().single()))

/** Assigns categories to many transactions at once, one update per distinct (category, transfer) outcome. */
export const useBulkCategorise = () =>
  useInvalidating<{ ids: string[]; category_id: string | null; is_transfer: boolean }[]>(['transactions', 'budget-transactions'], async (groups) => {
    for (const g of groups) {
      for (let i = 0; i < g.ids.length; i += 200) {
        // Only rows still uncategorised: a choice made in the meantime is never overwritten.
        unwrap(
          await supabase
            .from('transactions')
            .update({ category_id: g.category_id, is_transfer: g.is_transfer })
            .in('id', g.ids.slice(i, i + 200))
            .is('category_id', null)
            .eq('is_transfer', false)
            .select('id'),
        )
      }
    }
  })

// --------------------------------------------------------------------------------------- Monzo
/** Starts the Monzo OAuth flow for the signed-in person and sends the browser to Monzo. */
/** The Monzo logins that have a developer client set up (names only). Empty if the function cannot say. */
export const useMonzoProfiles = () =>
  useQuery({
    queryKey: ['monzo-profiles'],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ profiles?: { id: string; label: string }[] }>('monzo-oauth', { body: { action: 'profiles' } })
      return error ? [] : (data?.profiles ?? [])
    },
  })

export const useConnectMonzo = () =>
  useMutation({
    /** With no profile, connects the signed-in person using the unnamed client. */
    mutationFn: async (profile: string | undefined) => {
      const { data, error } = await supabase.functions.invoke<{ url: string }>('monzo-oauth', { body: profile ? { profile } : {} })
      if (error || !data?.url) throw new Error(error?.message ?? 'Could not start the Monzo connection')
      window.location.assign(data.url)
    },
  })

export const useSyncMonzo = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ results: (SyncOutcome & { accounts?: number; transactions?: number; notes?: string[] })[] }>('monzo-sync', { body: {} })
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
      const pending: { id: string; description: string | null; merchant: string | null; merchant_name?: string | null; monzo_category: string | null }[] = []
      for (let offset = 0; ; offset += 1000) {
        const page = unwrap(
          await supabase
            .from('transactions')
            .select('*')
            .is('category_id', null)
            .eq('is_transfer', false)
            .gte('date', HISTORY_START)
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

// ------------------------------------------------------------------------- planning (phase 6)
export const useAssumptionRows = () =>
  useQuery({ queryKey: ['assumption-rows'], queryFn: async () => unwrap(await supabase.from('assumptions').select('*').order('effective_from', { ascending: false })) })

/** Saves a new value for an assumption effective today (older values stay as history). */
export const useSetAssumption = () =>
  useInvalidating<{ key: string; value_type: 'rate' | 'amount' | 'integer' | 'text'; value_numeric?: number; value_text?: string; notes?: string | null }>(
    ['assumption-rows', 'assumptions'],
    async (v) =>
      unwrap(
        await supabase
          .from('assumptions')
          .upsert({ ...v, effective_from: today() }, { onConflict: 'household_id,key,effective_from' })
          .select()
          .single(),
      ),
  )

export const useIncomeSources = () => useQuery({ queryKey: ['income'], queryFn: async () => unwrap(await supabase.from('income_sources').select('*').order('person').order('type')) })

export const useUpdateIncome = () =>
  useInvalidating<{ id: string; gross_annual?: number; salary_sacrifice_monthly?: number; bonus_sacrifice_annual?: number; pay_month?: number }>(['income'], async ({ id, ...v }) =>
    unwrap(await supabase.from('income_sources').update(v).eq('id', id).select().single()),
  )

/** Creates a person's salary or bonus record the first time one of its figures is typed. */
export const useAddIncome = () =>
  useInvalidating<{ person: 'Hope' | 'Vanessa'; type: 'salary' | 'bonus'; gross_annual?: number; salary_sacrifice_monthly?: number; bonus_sacrifice_annual?: number; pay_month?: number }>(['income'], async (v) =>
    unwrap(await supabase.from('income_sources').insert({ ...v, source: v.type === 'salary' ? 'Salary' : 'Bonus', frequency: v.type === 'salary' ? 'monthly' : 'annual' }).select().single()),
  )

export interface TaxYearRow {
  start_year: number
  personal_allowance: number
  pa_taper_threshold: number
  basic_limit: number
  higher_limit: number
  basic_rate: number
  higher_rate: number
  additional_rate: number
  ni_primary_threshold: number
  ni_upper_earnings: number
  ni_main_rate: number
  ni_upper_rate: number
}

/** Adds or corrects one tax year (matched on the household and its starting year). */
export const useSaveTaxYear = () =>
  useInvalidating<TaxYearRow & { id?: string; household_id?: string }>(['tax-years'], async (row) => {
    // The row's id and household stay as they are: the upsert matches on the year.
    const values: TaxYearRow & { id?: string; household_id?: string } = { ...row }
    delete values.id
    delete values.household_id
    return unwrap(await supabase.from('tax_years').upsert(values, { onConflict: 'household_id,start_year' }).select('id'))
  })

export const useTaxYears = () => useQuery({ queryKey: ['tax-years'], queryFn: async () => unwrap(await supabase.from('tax_years').select('*').order('start_year')) })

export const usePensionPots = () => useQuery({ queryKey: ['pensions'], queryFn: async () => unwrap(await supabase.from('pension_pots').select('*').order('owner')) })

export const useUpdatePension = () =>
  useInvalidating<{ id: string; your_monthly?: number; employer_monthly?: number; employer_pct_of_base?: number | null; years_to_retirement?: number }>(['pensions'], async ({ id, ...v }) =>
    unwrap(await supabase.from('pension_pots').update(v).eq('id', id).select().single()),
  )

export const useUpdateLoanNumber = () =>
  useInvalidating<{ id: string; loan_number: string | null }>(['loans'], async ({ id, loan_number }) => unwrap(await supabase.from('loans').update({ loan_number }).eq('id', id).select().single()))

export const useLoans = () => useQuery({ queryKey: ['loans'], queryFn: async () => unwrap(await supabase.from('loans').select('*').order('name')) })

export const useLoanTransactions = () =>
  useQuery({
    queryKey: ['loan-transactions'],
    queryFn: async () => {
      const rows: { loan_id: string; date: string; description: string; principal: number; interest: number; fees: number }[] = []
      for (let offset = 0; ; offset += 1000) {
        const page = unwrap(
          await supabase.from('loan_transactions').select('loan_id, date, description, principal, interest, fees').order('date').range(offset, offset + 999),
        )
        rows.push(...page)
        if (page.length < 1000) break
      }
      return rows
    },
  })

export const useLoanImports = () =>
  useQuery({ queryKey: ['loan-imports'], queryFn: async () => unwrap(await supabase.from('loan_imports').select('*').order('imported_at', { ascending: false }).limit(30)) })

/** Keys (loan, date, description, amounts, occurrence) of ledger lines already stored for a loan in a date range. */
export async function existingLoanKeys(loanId: string, from: string, to: string): Promise<Set<string>> {
  const keys = new Set<string>()
  for (let offset = 0; ; offset += 1000) {
    const page = unwrap(
      await supabase
        .from('loan_transactions')
        .select('loan_id, date, description, principal, interest, fees, occurrence')
        .eq('loan_id', loanId)
        .gte('date', from)
        .lte('date', to)
        .order('date')
        .order('id')
        .range(offset, offset + 999),
    )
    for (const r of page) keys.add(storedKey(r))
    if (page.length < 1000) break
  }
  return keys
}

export interface LoanImportInput {
  loanId: string
  fileName: string
  fileHash: string
  rows: { date: string; description: string; principal: number; interest: number; fees: number; occurrence: number }[]
  totalRows: number
  periodStart: string | null
  periodEnd: string | null
  statementBalance: number | null
  ledgerBalance: number | null
  mapping: NonNullable<Json>
}

/** Adds the lines not yet stored, logs the import and saves the mapping for next time. */
export const useImportLoanStatement = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (i: LoanImportInput) => {
      for (let n = 0; n < i.rows.length; n += 500) {
        unwrap(await supabase.from('loan_transactions').insert(i.rows.slice(n, n + 500).map((r) => ({ ...r, loan_id: i.loanId }))).select('id'))
      }
      unwrap(await supabase.from('loans').update({ statement_mapping: i.mapping }).eq('id', i.loanId).select('id').single())
      return unwrap(
        await supabase
          .from('loan_imports')
          .insert({
            loan_id: i.loanId,
            file_name: i.fileName,
            file_hash: i.fileHash,
            row_count: i.totalRows,
            inserted_count: i.rows.length,
            skipped_count: i.totalRows - i.rows.length,
            period_start: i.periodStart,
            period_end: i.periodEnd,
            statement_balance: i.statementBalance,
            ledger_balance: i.ledgerBalance,
          })
          .select()
          .single(),
      )
    },
    onSuccess: () => Promise.all(['loan-transactions', 'loan-imports', 'loans'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

/** Planned asset sales, each valued at its account's current value (entered once, on the Accounts page). */
export function usePlannedSales() {
  const sales = useQuery({ queryKey: ['planned-sales'], queryFn: async () => unwrap(await supabase.from('planned_asset_sales').select('*').order('sale_month')) })
  const accounts = useAccounts()
  const snapshots = useSnapshots()
  const rates = useRates()
  const ready = sales.data && accounts.data && snapshots.data && !rates.isLoading
  const values = ready
    ? new Map(
        valueAccounts(accounts.data!, snapshots.data!, rates.rates)
          .filter((v) => v.account.is_active && v.gbp !== null)
          .map((v) => [v.account.id, v.gbp!.toDecimalPlaces(4).toNumber()]),
      )
    : null
  return {
    data: values ? valuePlannedSales(sales.data!, values) : undefined,
    isLoading: sales.isLoading || accounts.isLoading || snapshots.isLoading || rates.isLoading,
    error: sales.error ?? accounts.error ?? snapshots.error ?? rates.error,
  }
}

export const useUpdateSale = () =>
  useInvalidating<{ id: string; proceeds?: number; sale_month?: number; allocation?: 'debt_paydown' | 'stocks_shares' }>(['planned-sales'], async ({ id, ...v }) =>
    unwrap(await supabase.from('planned_asset_sales').update(v).eq('id', id).select().single()),
  )

export const usePlannedInvestments = () => useQuery({ queryKey: ['planned-investments'], queryFn: async () => unwrap(await supabase.from('planned_investments').select('month, amount').order('month')) })

export const useCurveInputs = () =>
  useQuery({
    queryKey: ['curve'],
    queryFn: async () => {
      const { data, error } = await supabase.from('fx_curve_inputs').select('*').maybeSingle()
      if (error) throw new Error(error.message)
      return data
    },
  })
export const useZeroRates = () => useQuery({ queryKey: ['zero-rates'], queryFn: async () => unwrap(await supabase.from('zero_rates').select('*').order('years')) })

export const useSaveCurveInputs = () =>
  useInvalidating<{ id: string; spot: number; direction: string; amount_per_month: number; first_month: number; last_month: number; valuation_date?: string }>(['curve'], async ({ id, ...v }) =>
    unwrap(await supabase.from('fx_curve_inputs').update(v).eq('id', id).select().single()),
  )

export const useUpdateZeroRate = () =>
  useInvalidating<{ id: string; gbp_rate: number; usd_rate: number }>(['zero-rates'], async ({ id, ...v }) =>
    unwrap(await supabase.from('zero_rates').update(v).eq('id', id).select().single()),
  )

/** Budget plan lines for a year with the category kind, for planning totals. */
export const useBudgetPlanLines = (year: number) =>
  useQuery({
    queryKey: ['budget-plan-lines', year],
    queryFn: async () => {
      const [plans, cats] = await Promise.all([budgetPlanFor(year), supabase.from('categories').select('id, kind, group').eq('is_active', true)])
      const kind = new Map(unwrap(cats).map((c) => [c.id, c.kind]))
      // Removed categories keep their amounts stored, but they no longer count.
      return plans.filter((p) => kind.has(p.category_id)).map((p) => ({ category_id: p.category_id, kind: (kind.get(p.category_id) ?? 'expense') as 'income' | 'expense', plan_annual: p.plan_annual }))
    },
  })

export const useScenarios = () => useQuery({ queryKey: ['scenarios'], queryFn: async () => unwrap(await supabase.from('scenarios').select('*').order('created_at')) })

export const useSaveScenario = () =>
  useInvalidating<{ name: string; assumptions: NonNullable<Json>; results: Json }>(['scenarios'], async (v) =>
    unwrap(await supabase.from('scenarios').upsert(v, { onConflict: 'household_id,name' }).select().single()),
  )

export const useDeleteScenario = () => useInvalidating<string>(['scenarios'], async (id) => unwrap(await supabase.from('scenarios').delete().eq('id', id).select().single()))

export const useAllowedEmails = () =>
  useQuery({ queryKey: ['allowed-emails'], queryFn: async () => unwrap(await supabase.from('allowed_emails').select('email, display_name, created_at').order('display_name')) })

// ------------------------------------------------------------------ statement uploads
export const useStatementSources = () =>
  useQuery({ queryKey: ['statement-sources'], queryFn: async () => unwrap(await supabase.from('statement_sources').select('*').order('name')) })

export const useStatementImports = () =>
  useQuery({
    queryKey: ['statement-imports'],
    queryFn: async () => unwrap(await supabase.from('statement_imports').select('*').order('imported_at', { ascending: false }).limit(30)),
  })

/** A new card or statement-fed account: creates the account (a card is a liability) and its statement source. */
export const useAddStatementSource = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { name: string; kind: 'credit_card' | 'wise' | 'bank'; owner: 'Hope' | 'Vanessa' | 'Joint'; currency: string }) => {
      const { data: account, error } = await supabase
        .from('accounts')
        .insert({ name: v.name, owner: v.owner, type: v.kind === 'credit_card' ? 'liability' : 'cash', currency: v.currency, provider: v.kind === 'wise' ? 'Wise' : null, source: 'manual' })
        .select('id')
        .single()
      if (error || !account) throw new Error(error?.message ?? 'Could not create the account')
      return unwrap(await supabase.from('statement_sources').insert({ account_id: account.id, name: v.name, kind: v.kind }).select().single())
    },
    onSuccess: () => Promise.all(['statement-sources', 'accounts'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

export const useSaveMapping = () =>
  useInvalidating<{ id: string; mapping: NonNullable<Json> }>(['statement-sources'], async ({ id, mapping }) =>
    unwrap(await supabase.from('statement_sources').update({ mapping }).eq('id', id).select().single()),
  )

/** external_ids of statement transactions already stored for an account in a date range. */
export async function existingStatementIds(accountId: string, from: string, to: string): Promise<Set<string>> {
  const ids = new Set<string>()
  for (let offset = 0; ; offset += 1000) {
    const page = unwrap(
      await supabase
        .from('transactions')
        .select('external_id')
        .eq('account_id', accountId)
        .eq('source', 'statement')
        .gte('date', from)
        .lte('date', to)
        .order('external_id')
        .range(offset, offset + 999),
    )
    for (const r of page) ids.add(r.external_id)
    if (page.length < 1000) break
  }
  return ids
}

export interface StatementImportInput {
  sourceId: string
  accountId: string
  fileName: string
  fileHash: string
  /** Rows not yet stored, already categorised. */
  rows: { external_id: string; date: string; amount: number; currency: string; description: string; category_id: string | null; is_transfer: boolean }[]
  totalRows: number
  periodStart: string | null
  periodEnd: string | null
  /** Balance to record on the period end date (amount owed for a card), if given. */
  closingBalance: number | null
  fxRateToGbp: number
  accountCurrency: string
}

export const useImportStatement = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (i: StatementImportInput) => {
      for (let n = 0; n < i.rows.length; n += 500) {
        unwrap(
          await supabase
            .from('transactions')
            .insert(i.rows.slice(n, n + 500).map((r) => ({ ...r, account_id: i.accountId, source: 'statement' })))
            .select('id'),
        )
      }
      if (i.closingBalance !== null && i.periodEnd) {
        unwrap(
          await supabase
            .from('balance_snapshots')
            .upsert(
              { account_id: i.accountId, as_of_date: i.periodEnd, native_value: i.closingBalance, fx_rate_to_gbp: i.fxRateToGbp, source: 'statement' },
              { onConflict: 'account_id,as_of_date' },
            )
            .select('id')
            .single(),
        )
      }
      return unwrap(
        await supabase
          .from('statement_imports')
          .insert({
            source_id: i.sourceId,
            file_name: i.fileName,
            file_hash: i.fileHash,
            row_count: i.totalRows,
            inserted_count: i.rows.length,
            skipped_count: i.totalRows - i.rows.length,
            period_start: i.periodStart,
            period_end: i.periodEnd,
            closing_balance: i.closingBalance,
          })
          .select()
          .single(),
      )
    },
    onSuccess: () => Promise.all(['statement-imports', 'transactions', 'budget-transactions', 'snapshots', 'accounts'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

/** The budget lines of a year that are worked out from other pages, and which of them were typed over. */
export function useBudgetLinks(year: number) {
  const categories = useCategories()
  const income = useIncomeSources()
  const taxYears = useTaxYears()
  const assumptionRows = useAssumptionRows()
  const queries = [categories, income, taxYears, assumptionRows]
  const ready = queries.every((q) => q.data)
  const assumptions = currentAssumptions(assumptionRows.data ?? [], today())
  const live = ready ? linkedBudget({ year, categories: categories.data!, income: income.data!, taxYears: taxYears.data!, assumptions }) : new Map<string, MonthlyAmounts>()
  // A frozen year keeps the lines it was frozen with, whatever the settings say now.
  const allFrozen = parseFrozen(assumptions.get('budget_frozen'))
  const frozen: FrozenYear | null = allFrozen[String(year)] ?? null
  return {
    linked: frozen ? thawLinked(frozen) : live,
    live,
    frozen,
    allFrozen,
    // Until hand-typed figures are switched on, the budget shows only what is worked out and what the transactions say.
    manualOn: assumptions.get('budget_manual_enabled') === 'yes',
    overrides: assumptions.get('budget_manual_enabled') === 'yes' ? parseBudgetOverrides(assumptions.get('budget_overrides')) : new Set<string>(),
    categories: categories.data ?? [],
    isLoading: queries.some((q) => q.isLoading),
    error: queries.find((q) => q.error)?.error ?? null,
  }
}

export interface AccountEdit {
  id: string
  name?: string
  owner?: 'Hope' | 'Vanessa' | 'Joint'
  type?: 'cash' | 'stocks_shares' | 'pension' | 'property' | 'other_property' | 'liability'
  provider?: string | null
}

/** Edits an account. A pension's owner follows its account's, so it is only changed here. */
export const useUpdateAccount = () =>
  useInvalidating<AccountEdit>(['accounts', 'pensions'], async ({ id, ...v }) => {
    unwrap(await supabase.from('accounts').update(v).eq('id', id).select('id'))
    if (v.provider !== undefined) unwrap(await supabase.from('pension_pots').update({ provider: v.provider }).eq('account_id', id).select('id'))
    if (v.owner === 'Hope' || v.owner === 'Vanessa') unwrap(await supabase.from('pension_pots').update({ owner: v.owner }).eq('account_id', id).select('id'))
  })

/** Providers offered in dropdowns: the saved list plus any already on an account or pension, with how many use each. */
export function useProviders() {
  const accounts = useAccounts()
  const pots = usePensionPots()
  const assumptionRows = useAssumptionRows()
  const stored = currentAssumptions(assumptionRows.data ?? [], today()).get('provider_list')
  let saved: string[] = []
  try {
    const v: unknown = JSON.parse(typeof stored === 'string' && stored !== '' ? stored : '[]')
    if (Array.isArray(v)) saved = v.filter((x): x is string => typeof x === 'string' && x !== '')
  } catch {
    saved = []
  }
  const uses = new Map<string, number>()
  for (const a of accounts.data ?? []) {
    const provider = a.provider ?? pots.data?.find((p) => p.account_id === a.id)?.provider
    if (provider) uses.set(provider, (uses.get(provider) ?? 0) + 1)
  }
  return { names: [...new Set([...saved, ...uses.keys()])].sort((a, b) => a.localeCompare(b)), uses }
}

export function useSaveProviderList() {
  const set = useSetAssumption()
  const args = (names: string[]) => ({ key: 'provider_list', value_type: 'text' as const, value_text: JSON.stringify(names), notes: 'Provider dropdown choices' })
  return {
    isPending: set.isPending,
    error: set.error,
    mutate: (names: string[], options?: { onSuccess?: () => void }) => set.mutate(args(names), options),
    mutateAsync: (names: string[]) => set.mutateAsync(args(names)),
  }
}

/** Renames a provider in the list and on everything that uses it. */
export function useRenameProvider() {
  const saveList = useSaveProviderList()
  return useInvalidating<{ from: string; to: string; list: string[] }>(['accounts', 'pensions'], async ({ from, to, list }) => {
    unwrap(await supabase.from('accounts').update({ provider: to }).eq('provider', from).select('id'))
    unwrap(await supabase.from('pension_pots').update({ provider: to }).eq('provider', from).select('id'))
    await saveList.mutateAsync(list.map((x) => (x === from ? to : x)))
  })
}

/** How much hangs off an account, shown before deleting it. */
export const useAccountContents = (id: string | null) =>
  useQuery({
    queryKey: ['account-contents', id],
    enabled: id !== null,
    staleTime: 0,
    queryFn: async () => {
      const [balances, transactions] = await Promise.all([
        supabase.from('balance_snapshots').select('account_id', { count: 'exact', head: true }).eq('account_id', id!),
        supabase.from('transactions').select('id', { count: 'exact', head: true }).eq('account_id', id!),
      ])
      const error = balances.error ?? transactions.error
      if (error) throw new Error(error.message)
      return { balances: balances.count ?? 0, transactions: transactions.count ?? 0 }
    },
  })

/** Deletes an account. The database removes its balances, transactions, pension pot and statement history with it. */
export const useDeleteAccount = () =>
  useInvalidating<string>(['accounts', 'snapshots', 'transactions', 'budget-transactions', 'pensions', 'planned-sales', 'statement-imports', 'positions', 'connections'], async (id) => {
    // A planned sale of the asset would otherwise stay behind without anything to take its value from.
    unwrap(await supabase.from('planned_asset_sales').delete().eq('account_id', id).select('id'))
    const deleted = unwrap(await supabase.from('accounts').delete().eq('id', id).select('id'))
    if (deleted.length === 0) throw new Error('The account was not deleted.')
    return deleted
  })

// ------------------------------------------------------------------ cards through Lunch Flow
export const useCardFeeds = () =>
  useQuery({ queryKey: ['card-feeds'], queryFn: async () => unwrap(await supabase.from('card_feeds').select('*').order('name')) })

export interface CardSyncResult {
  status: 'ok' | 'partial' | 'error'
  cards: { name: string; linked: boolean; added: number; matched: number; message?: string }[]
  message?: string
}

const CARD_QUERIES = ['card-feeds', 'connections', 'accounts', 'snapshots', 'transactions', 'budget-transactions', 'statement-sources', 'loan-transactions', 'loans']

async function syncCards(): Promise<CardSyncResult> {
  const { data, error } = await supabase.functions.invoke<CardSyncResult>('lunchflow-sync', { body: {} })
  if (error || !data) throw new Error(error?.message ?? 'The card sync did not answer')
  return data
}

export const useSyncCards = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: syncCards,
    onSettled: () => Promise.all(CARD_QUERIES.map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

export interface CardLink {
  feedId: string
  /** An existing account, 'new' to create one, or null to stop syncing the card. */
  target: string | 'new' | null
  name: string
  currency: string
  owner: 'Hope' | 'Vanessa' | 'Joint'
  /** For a new account: a credit card (a liability) or an account holding money. */
  kind: 'card' | 'cash'
  /** The bank or card issuer, kept on a new account. */
  provider: string | null
}

/**
 * Chooses the account a card or cash account feeds, then syncs. The account is also set up for statement uploads, so that history
 * from before the connection can be added by CSV.
 */
export const useLinkCard = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: CardLink): Promise<CardSyncResult> => {
      let accountId = v.target
      // Statements are read the same way for a card as for a bank account; Wise has its own layout.
      const statementKind = v.kind === 'card' ? 'credit_card' : /wise/i.test(v.provider ?? '') ? 'wise' : 'bank'
      if (accountId === 'new') {
        const created = unwrap(
          await supabase.from('accounts').insert({ name: v.name, owner: v.owner, type: v.kind === 'card' ? 'liability' : 'cash', currency: v.currency, provider: v.provider, source: 'manual' }).select('id'),
        )
        accountId = created[0]!.id
      } else if (accountId) {
        unwrap(await supabase.from('accounts').update({ owner: v.owner }).eq('id', accountId).select('id'))
      }
      if (accountId) {
        const existing = unwrap(await supabase.from('statement_sources').select('id').eq('account_id', accountId))
        if (existing.length === 0) unwrap(await supabase.from('statement_sources').insert({ account_id: accountId, name: v.name, kind: statementKind }).select('id'))
        // An account takes one card: any other card feeding it lets go first.
        unwrap(await supabase.from('card_feeds').update({ account_id: null }).eq('account_id', accountId).neq('id', v.feedId).select('id'))
      }
      unwrap(await supabase.from('card_feeds').update({ account_id: accountId }).eq('id', v.feedId).select('id'))
      return syncCards()
    },
    onSettled: () => Promise.all(CARD_QUERIES.map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

/** Transactions already synced to a card account around a statement's dates, so an overlapping CSV adds nothing twice. */
export async function syncedCardRows(accountId: string, from: string, to: string): Promise<MatchRow[]> {
  const shift = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)
  const rows: MatchRow[] = []
  for (let offset = 0; ; offset += 1000) {
    const page = unwrap(
      await supabase
        .from('transactions')
        .select('date, amount, description, merchant_name')
        .eq('account_id', accountId)
        .eq('source', 'lunchflow')
        .gte('date', shift(from, -3))
        .lte('date', shift(to, 3))
        .order('id')
        .range(offset, offset + 999),
    )
    for (const r of page) rows.push({ ...r, amount: Number(r.amount) })
    if (page.length < 1000) break
  }
  return rows
}

/** Chooses which Lunch Flow account a loan is checked against (or none), then reads it. */
export const useLinkLoanFeed = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { loanId: string; feedId: string | null }): Promise<CardSyncResult> => {
      unwrap(await supabase.from('card_feeds').update({ loan_id: null }).eq('loan_id', v.loanId).select('id'))
      if (v.feedId) unwrap(await supabase.from('card_feeds').update({ loan_id: v.loanId }).eq('id', v.feedId).select('id'))
      return syncCards()
    },
    onSettled: () => Promise.all(CARD_QUERIES.map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

// ------------------------------------------------------------------ exchange rate feed
export const useFxFeedRun = () =>
  useQuery({
    queryKey: ['fx-runs'],
    queryFn: async () => unwrap(await supabase.from('sync_runs').select('status, error, finished_at').eq('provider', 'fx').order('started_at', { ascending: false }).limit(1))[0] ?? null,
  })

export const useUpdateRates = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke<{ results: { status: 'ok' | 'partial' | 'error'; saved: number; kept: number; message?: string }[] }>('fx-sync', { body: {} })
      if (error || !data?.results[0]) throw new Error(error?.message ?? 'The rate update did not answer')
      return data.results[0]
    },
    onSettled: () => Promise.all(['fx', 'fx-runs'].map((k) => qc.invalidateQueries({ queryKey: [k] }))),
  })
}

