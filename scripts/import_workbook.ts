// Imports accounts, FX rates and current balances from the workbook extract (scripts/extract_workbook.py).
// Needs the SERVICE ROLE (or secret) key, so run it from your machine only.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import_workbook.ts reference/workbook-extract.json [YYYY-MM-DD]
//
// The optional date is the balance snapshot date (default: today). Idempotent: re-running updates the
// same accounts, rates and that day's snapshots. Afterwards run `npm run reconcile`.
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'

interface Extract {
  accounts: { name: string; owner: string; type: string; currency: string; native: number; source: string; notes: string | null }[]
  fx: { currency: string; rate_to_gbp: number; as_of: string | null; source: string | null }[]
  planning?: {
    baseline_scenario?: Record<string, number>
    income_sources: { person: string; source: string; type: string; gross_annual: number; salary_sacrifice_monthly: number; bonus_sacrifice_annual: number; pay_month: number | null }[]
    pensions: { account: string; owner: string; provider: string | null; your_monthly: number; employer_monthly: number; employer_pct_of_base: number | null; years_to_retirement: number }[]
    loans: { loan_id: string; name: string; open_date: string; opening_balance: number }[]
    loan_transactions: { date: string; loan_id: string; description: string; principal: number; interest: number; fees: number }[]
    fx_curve: { spot: number; valuation_date: string; direction: string; amount_per_month: number; first_month: number; last_month: number }
    zero_rates: { tenor: string; years: number; gbp_rate: number; usd_rate: number; notes: string | null }[]
    asset_sales: { asset: string; account: string; proceeds: number; sale_month: number; allocation: string }[]
    planned_investments: { month: string; amount: number }[]
  }
  budget?: { budget_year: number; lines: { category: string; kind: string; plan_annual: number; actuals: Record<string, number> }[] }
}

const need = (k: string): string => {
  const v = process.env[k]
  if (!v) throw new Error(`Missing env var ${k}`)
  return v
}
const fail = (what: string, error: { message: string } | null) => {
  if (error) throw new Error(`${what}: ${error.message}`)
}

const [file, dateArg] = process.argv.slice(2)
if (!file) throw new Error('Usage: node scripts/import_workbook.ts <extract.json> [snapshot date]')
const snapshotDate = dateArg ?? new Date().toISOString().slice(0, 10)
const extract = JSON.parse(readFileSync(file, 'utf8')) as Extract

const admin = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { autoRefreshToken: false, persistSession: false },
})

const { data: households, error: hErr } = await admin.from('households').select('id')
fail('households', hErr)
if (households?.length !== 1) throw new Error(`Expected exactly one household, found ${households?.length}. Add an allowed email first (README: "Who can sign in").`)
const household_id = households[0]!.id

const { data: run, error: runErr } = await admin
  .from('sync_runs')
  .insert({ household_id, provider: 'workbook_import' })
  .select('id')
  .single()
fail('sync_runs', runErr)

try {
  // FX: skip GBP (seeded). Rates are stored at 8 decimal places.
  const fxRows = extract.fx
    .filter((r) => r.currency !== 'GBP' && r.as_of)
    .map((r) => ({
      household_id,
      currency: r.currency,
      rate_to_gbp: Number(r.rate_to_gbp.toFixed(8)),
      as_of: r.as_of!,
      source: r.source ?? 'workbook',
      is_override: false,
    }))
  const fx = await admin.from('fx_rates').upsert(fxRows, { onConflict: 'household_id,currency,as_of' })
  fail('fx_rates', fx.error)

  const accRows = extract.accounts.map((a) => ({
    household_id,
    name: a.name,
    owner: a.owner as 'Hope' | 'Vanessa' | 'Joint',
    type: a.type as 'cash',
    currency: a.currency,
    source: a.source as 'manual',
    notes: a.notes,
  }))
  const acc = await admin.from('accounts').upsert(accRows, { onConflict: 'household_id,name' }).select('id, name, currency')
  fail('accounts', acc.error)

  const rateOf = (ccy: string) => (ccy === 'GBP' ? 1 : Number(fxRows.find((r) => r.currency === ccy)?.rate_to_gbp))
  const snaps = acc.data!.map((a) => {
    const native = extract.accounts.find((x) => x.name === a.name)!.native
    const fx_rate_to_gbp = rateOf(a.currency)
    if (!(fx_rate_to_gbp > 0)) throw new Error(`No FX rate for ${a.currency} (${a.name})`)
    return { household_id, account_id: a.id, as_of_date: snapshotDate, native_value: native, fx_rate_to_gbp, source: 'workbook_import' }
  })
  const sn = await admin.from('balance_snapshots').upsert(snaps, { onConflict: 'account_id,as_of_date' })
  fail('balance_snapshots', sn.error)

  // Budget plan (annual per category) and typed monthly actuals for months that have finished. Zero actuals are
  // skipped (they would only mask real transactions), as are future months, which hold plan values (D2).
  let budgetRows = 0
  if (extract.budget) {
    const { data: cats, error: catErr } = await admin.from('categories').select('id, name').eq('household_id', household_id)
    fail('categories', catErr)
    const idOf = new Map(cats!.map((c) => [c.name, c.id]))
    const currentMonth = snapshotDate.slice(0, 7)
    const plans: { household_id: string; budget_year: number; category_id: string; plan_annual: number }[] = []
    const overrides: { household_id: string; month: string; category_id: string; amount: number; notes: string }[] = []
    for (const l of extract.budget.lines) {
      const category_id = idOf.get(l.category)
      if (!category_id) throw new Error(`Budget category "${l.category}" is not in the database (seed_household)`)
      plans.push({ household_id, budget_year: extract.budget.budget_year, category_id, plan_annual: l.plan_annual })
      for (const [month, amount] of Object.entries(l.actuals)) {
        if (month >= currentMonth || amount === 0) continue
        overrides.push({ household_id, month: `${month}-01`, category_id, amount, notes: 'Imported from the workbook' })
      }
    }
    const p = await admin.from('budget_plans').upsert(plans, { onConflict: 'household_id,budget_year,category_id' })
    fail('budget_plans', p.error)
    const o = await admin.from('monthly_actual_overrides').upsert(overrides, { onConflict: 'household_id,month,category_id' })
    fail('monthly_actual_overrides', o.error)
    budgetRows = plans.length + overrides.length
    console.log(`Imported ${plans.length} budget lines and ${overrides.length} monthly actuals.`)
  }

  // Income, pensions, loans and the GBPUSD tool inputs.
  let planningRows = 0
  const pl = extract.planning
  if (pl) {
    const accountId = new Map(acc.data!.map((a) => [a.name, a.id]))
    const need = (name: string) => {
      const id = accountId.get(name)
      if (!id) throw new Error(`Account "${name}" not found`)
      return id
    }
    const run = async (what: string, q: PromiseLike<{ error: { message: string } | null }>) => fail(what, (await q).error)

    await run('income_sources', admin.from('income_sources').upsert(
      pl.income_sources.map((i) => ({ household_id, ...i, type: i.type as 'salary', person: i.person as 'Hope' })),
      { onConflict: 'household_id,person,source,type' }))

    await run('pension_pots', admin.from('pension_pots').upsert(
      pl.pensions.map((p) => ({
        household_id, account_id: need(p.account), owner: p.owner as 'Hope', provider: p.provider?.includes('Placeholder') ? null : p.provider,
        your_monthly: p.your_monthly, employer_monthly: p.employer_monthly, employer_pct_of_base: p.employer_pct_of_base,
        years_to_retirement: p.years_to_retirement,
      })),
      { onConflict: 'account_id' }))

    const loanRes = await admin.from('loans').upsert(
      pl.loans.map((l) => ({ household_id, name: l.name, owner: 'Hope' as const, currency: 'USD', opening_balance: l.opening_balance, open_date: l.open_date, account_id: accountId.get('Hope Student Loan') ?? null })),
      { onConflict: 'household_id,name' }).select('id, name')
    fail('loans', loanRes.error)
    // The servicer's loan numbers, as printed on the loan statements.
    for (const [name, loan_number] of Object.entries({ 'UAS Loan 1': '360021747374', 'UAS Loan 2': '360021592791' })) {
      fail('loan numbers', (await admin.from('loans').update({ loan_number }).eq('household_id', household_id).eq('name', name)).error)
    }
    const loanOf = new Map(pl.loans.map((l) => [l.loan_id, loanRes.data!.find((x) => x.name === l.name)!.id]))
    // Identical lines on one day are separate transactions: number them 1, 2, ... in file order.
    const seen = new Map<string, number>()
    const ledger = pl.loan_transactions.map((t) => {
      const key = [t.loan_id, t.date, t.description, t.principal, t.interest, t.fees].join('|')
      const occurrence = (seen.get(key) ?? 0) + 1
      seen.set(key, occurrence)
      return { household_id, loan_id: loanOf.get(t.loan_id)!, date: t.date, description: t.description, principal: t.principal, interest: t.interest, fees: t.fees, occurrence }
    })
    for (let i = 0; i < ledger.length; i += 500) {
      await run('loan_transactions', admin.from('loan_transactions').upsert(ledger.slice(i, i + 500), { onConflict: 'loan_id,date,description,principal,interest,fees,occurrence', ignoreDuplicates: true }))
    }

    // The workbook's pasted baseline net-worth row becomes a saved scenario to compare against (workbook-logic.md D11).
    if (pl.baseline_scenario && Object.keys(pl.baseline_scenario).length > 0) {
      await run('scenarios', admin.from('scenarios').upsert(
        { household_id, name: 'Workbook baseline (pasted)', assumptions: { note: 'Net worth row pasted into the workbook Dashboard (B36:I36), before this app' }, results: { netWorth: pl.baseline_scenario } },
        { onConflict: 'household_id,name' }))
    }

    await run('fx_curve_inputs', admin.from('fx_curve_inputs').update({ ...pl.fx_curve }).eq('household_id', household_id))
    await run('zero_rates', admin.from('zero_rates').upsert(pl.zero_rates.map((z) => ({ household_id, ...z })), { onConflict: 'household_id,years' }))
    // No natural key: replace the household's planned sales with the workbook's.
    await run('planned_asset_sales (clear)', admin.from('planned_asset_sales').delete().eq('household_id', household_id))
    await run('planned_asset_sales', admin.from('planned_asset_sales').insert(
      pl.asset_sales.map((a) => ({ household_id, asset: a.asset, account_id: accountId.get(a.account) ?? null, proceeds: a.proceeds, sale_month: a.sale_month, allocation: a.allocation as 'stocks_shares' }))))
    await run('planned_investments', admin.from('planned_investments').upsert(pl.planned_investments.map((m) => ({ household_id, ...m })), { onConflict: 'household_id,month' }))
    planningRows = pl.income_sources.length + pl.pensions.length + pl.loans.length + pl.loan_transactions.length + pl.zero_rates.length + pl.asset_sales.length + pl.planned_investments.length
    console.log(`Imported planning data: ${pl.loan_transactions.length} loan transactions, ${pl.pensions.length} pensions, ${pl.income_sources.length} income sources.`)
  }

  const rows = fxRows.length + accRows.length + snaps.length + budgetRows + planningRows
  await admin.from('sync_runs').update({ status: 'ok', rows, finished_at: new Date().toISOString() }).eq('id', run!.id)
  console.log(`Imported ${accRows.length} accounts, ${fxRows.length} FX rates, ${snaps.length} balances (snapshot ${snapshotDate}).`)
} catch (e) {
  await admin
    .from('sync_runs')
    .update({ status: 'error', error: e instanceof Error ? e.message : String(e), finished_at: new Date().toISOString() })
    .eq('id', run!.id)
  throw e
}
