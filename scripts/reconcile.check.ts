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
    }
  }
  const admin = createClient(url!, key!, { auth: { persistSession: false } })
  const [acc, snap, fx] = await Promise.all([
    admin.from('accounts').select('*'),
    admin.from('balance_snapshots').select('account_id, as_of_date, native_value'),
    admin.from('fx_rates').select('currency, rate_to_gbp, as_of, is_override'),
  ])
  for (const r of [acc, snap, fx]) if (r.error) throw new Error(r.error.message)
  const rates = currentRates(fx.data!)
  const valued = valueAccounts(acc.data! as AccountRow[], snap.data!, rates)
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
