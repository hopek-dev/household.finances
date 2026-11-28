// @vitest-environment node
// Compares what is in the database with the workbook's own cached results. Run after importing:
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run reconcile
//
// Uses the app's own finance library, so it also proves the app computes what the workbook did.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { currentRates, rateTable, summariseNetWorth, toBalances, valueAccounts, type AccountRow } from '@/lib/finance'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const extractPath = process.env.WORKBOOK_EXTRACT ?? 'reference/workbook-extract.json'
const TOLERANCE = 0.01 // pounds; rates are stored at 8 decimal places, so differences are well under this

describe.skipIf(!url || !key)('workbook reconciliation', async () => {
  const extract = JSON.parse(readFileSync(extractPath, 'utf8')) as {
    accounts: { name: string; gbp: number }[]
    golden: {
      net_worth: number
      investable: number
      illiquid: number
      assets: number
      liabilities: number
      by_owner: Record<string, { assets: number; liabilities: number }>
      budget_plan_income?: number
      budget_plan_expenses?: number
      loan_balances_usd?: Record<string, number>
      planned_investments_total?: number
    }
    budget?: { budget_year: number }
    planning?: { loans: { loan_id: string; name: string }[]; loan_transactions: { loan_id: string }[]; planned_investments: { amount: number }[] }
  }
  const admin = createClient(url!, key!, { auth: { persistSession: false } })
  const [acc, snap, fx] = await Promise.all([
    admin.from('accounts').select('*'),
    admin.from('balance_snapshots').select('account_id, as_of_date, native_value'),
    admin.from('fx_rates').select('currency, rate_to_gbp, as_of, is_override'),
  ])
  for (const r of [acc, snap, fx]) if (r.error) throw new Error(r.error.message)
  const rates = currentRates(fx.data!)
  // Only the accounts the workbook defined: live accounts added later (for example by the Monzo sync) are
  // not part of the workbook's net worth and would otherwise double count its placeholder cash accounts.
  const workbookNames = new Set(extract.accounts.map((a) => a.name))
  const valued = valueAccounts(acc.data!.filter((a) => workbookNames.has(a.name)) as AccountRow[], snap.data!, rates)
  const s = summariseNetWorth(toBalances(valued), rateTable(rates))
  const near = (actual: number, expected: number) => expect(Math.abs(actual - expected)).toBeLessThan(TOLERANCE)

  it('imported every workbook account with a balance', () => {
    for (const a of extract.accounts) {
      const v = valued.find((x) => x.account.name === a.name)
      expect(v, `${a.name} missing`).toBeDefined()
      near(v!.gbp!.toNumber(), a.gbp)
    }
    expect(valued.length).toBe(extract.accounts.length)
  })

  it('matches the Dashboard headline figures', () => {
    near(s.netWorth.toNumber(), extract.golden.net_worth)
    near(s.assets.toNumber(), extract.golden.assets)
    near(s.liabilities.toNumber(), extract.golden.liabilities)
    near(s.investable.toNumber(), extract.golden.investable)
    near(s.illiquid.toNumber(), extract.golden.illiquid)
  })

  it('has the workbook budget plan totals (Budget!B13 and B55)', async () => {
    if (!extract.budget || extract.golden.budget_plan_income === undefined) return
    const [plans, cats] = await Promise.all([
      admin.from('budget_plans').select('category_id, plan_annual').eq('budget_year', extract.budget.budget_year),
      admin.from('categories').select('id, kind'),
    ])
    if (plans.error || cats.error) throw new Error((plans.error ?? cats.error)!.message)
    const kind = new Map(cats.data!.map((c) => [c.id, c.kind]))
    const total = (k: string) => plans.data!.filter((p) => kind.get(p.category_id) === k).reduce((a, p) => a + Number(p.plan_annual), 0)
    near(total('income'), extract.golden.budget_plan_income)
    near(total('expense'), extract.golden.budget_plan_expenses!)
  })

  it('has the workbook loan ledger and balances (Loan Actuals!E5:E6)', async () => {
    if (!extract.planning || !extract.golden.loan_balances_usd) return
    const { data: loans, error } = await admin.from('loans').select('id, name')
    if (error) throw new Error(error.message)
    const txns = await admin.from('loan_transactions').select('loan_id, total')
    if (txns.error) throw new Error(txns.error.message)
    // At least the workbook's lines: statements uploaded afterwards add more, and the balances below still match
    // as long as those additions net to zero, which is the case until you upload a real statement.
    expect(txns.data!.length).toBeGreaterThanOrEqual(extract.planning.loan_transactions.length)
    for (const l of extract.planning.loans) {
      const id = loans!.find((x) => x.name === l.name)!.id
      const balance = txns.data!.filter((t) => t.loan_id === id).reduce((a, t) => a + Number(t.total), 0)
      near(balance, extract.golden.loan_balances_usd[l.loan_id]!)
    }
  })

  it('has the workbook baseline as a saved scenario', async () => {
    const base = (extract.planning as { baseline_scenario?: Record<string, number> } | undefined)?.baseline_scenario
    if (!base) return
    const { data, error } = await admin.from('scenarios').select('results').eq('name', 'Workbook baseline (pasted)').single()
    if (error) throw new Error(error.message)
    const nw = (data.results as { netWorth: Record<string, number> }).netWorth
    expect(Object.keys(nw).sort()).toEqual(Object.keys(base).sort())
    for (const [year, v] of Object.entries(base)) near(nw[year]!, v)
  })

  it('has the workbook planned investments (Budget!B63)', async () => {
    if (!extract.planning || extract.golden.planned_investments_total === undefined) return
    const { data, error } = await admin.from('planned_investments').select('amount')
    if (error) throw new Error(error.message)
    near(data!.reduce((a, r) => a + Number(r.amount), 0), extract.golden.planned_investments_total)
  })

  it('matches the by-owner table once the CFD account counts as Joint (D9)', () => {
    const g = extract.golden.by_owner
    near(s.byOwner.Hope.assets.toNumber(), g.Hope!.assets)
    near(s.byOwner.Vanessa.assets.toNumber(), g.Vanessa!.assets)
    // The workbook left the CFD account (owner "Both", 740) out of every owner row.
    near(s.byOwner.Joint.assets.toNumber(), g.Joint!.assets + 740)
    const total = s.byOwner.Hope.netWorth.plus(s.byOwner.Vanessa.netWorth).plus(s.byOwner.Joint.netWorth)
    near(total.toNumber(), extract.golden.net_worth)
  })
})
