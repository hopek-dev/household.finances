// Brings the student-loan history from a household workbook into the database, checking it against the
// balance the workbook itself states. Safe to re-run and safe to run on an overlapping or older workbook:
// only lines not already stored are added. Needs the SERVICE ROLE (or secret) key, so run it from your machine only.
//
//   python scripts/extract_loan_history.py "C:\path\to\workbook.xlsx" reference/loan-history.json
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/import_loan_history.ts reference/loan-history.json [--dry-run] [--force]
//
// --dry-run  report what would be added and whether it reconciles; write nothing.
// --force    write even if the resulting balance does not match the workbook (not recommended).
//
// Exit code 0 = reconciled (or nothing to do), 1 = problem or mismatch.
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { createClient } from '@supabase/supabase-js'
import { balanceAsOf, ledgerKey, numberOccurrences } from '../src/lib/loan-ledger.ts'

interface History {
  source_file: string
  source_sha256: string
  as_of: string
  stated_balances_usd: Record<string, number>
  loans: { loan_id: string; name: string; open_date: string; opening_balance: number }[]
  loan_transactions: { date: string; loan_id: string; description: string; principal: number; interest: number; fees: number }[]
}

const need = (k: string): string => {
  const v = process.env[k]
  if (!v) throw new Error(`Missing env var ${k}`)
  return v
}

const { values, positionals } = parseArgs({ allowPositionals: true, options: { 'dry-run': { type: 'boolean' }, force: { type: 'boolean' } } })
const file = positionals[0]
if (!file) throw new Error('Usage: node scripts/import_loan_history.ts <loan-history.json> [--dry-run] [--force]')
const dryRun = Boolean(values['dry-run'])
const history = JSON.parse(readFileSync(file, 'utf8')) as History

const admin = createClient(need('SUPABASE_URL'), need('SUPABASE_SERVICE_ROLE_KEY'), { auth: { autoRefreshToken: false, persistSession: false } })
const must = <T>(what: string, r: { data: T | null; error: { message: string } | null }): T => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`)
  return r.data as T
}
const money = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const households = must('households', await admin.from('households').select('id'))
if (households.length !== 1) throw new Error(`Expected exactly one household, found ${households.length}. Add an allowed email first (README: "Who can sign in").`)
const household_id = households[0]!.id

// ---- loans: reuse the ones that exist (and insist they are the same loans), create the ones that do not
const existingLoans = must('loans', await admin.from('loans').select('id, name, open_date, opening_balance'))
const accountId = must('accounts', await admin.from('accounts').select('id').eq('name', 'Hope Student Loan').maybeSingle())?.id ?? null
const loanIds = new Map<string, string>() // "Loan 1" -> uuid (null until created in a dry run)
const toCreate: History['loans'] = []
for (const l of history.loans) {
  const hit = existingLoans.find((e) => e.name === l.name)
  if (!hit) {
    toCreate.push(l)
    continue
  }
  if (hit.open_date !== l.open_date || Number(hit.opening_balance) !== l.opening_balance) {
    throw new Error(`Loan "${l.name}" exists with a different open date or opening balance (${hit.open_date}, ${hit.opening_balance} vs ${l.open_date}, ${l.opening_balance}). Not changing it.`)
  }
  loanIds.set(l.loan_id, hit.id)
}
if (!dryRun) {
  for (const l of toCreate) {
    const created = must(
      `create loan ${l.name}`,
      await admin
        .from('loans')
        .insert({ household_id, name: l.name, owner: 'Hope', currency: 'USD', opening_balance: l.opening_balance, open_date: l.open_date, account_id: accountId })
        .select('id')
        .single(),
    )
    loanIds.set(l.loan_id, created.id)
  }
}

// ---- compare the file with what is stored
interface Plan {
  loan: History['loans'][number]
  inFile: number
  alreadyStored: number
  fresh: (History['loan_transactions'][number] & { occurrence: number })[]
  projected: number
  stated: number
  extraStored: number
}
const plans: Plan[] = []
let ok = true
for (const loan of history.loans) {
  const id = loanIds.get(loan.loan_id)
  const stored: { date: string; description: string; principal: number; interest: number; fees: number; occurrence: number }[] = []
  if (id) {
    for (let offset = 0; ; offset += 1000) {
      const page = must(
        'ledger',
        await admin.from('loan_transactions').select('date, description, principal, interest, fees, occurrence').eq('loan_id', id).order('date').order('id').range(offset, offset + 999),
      )
      stored.push(...page.map((r) => ({ ...r, principal: Number(r.principal), interest: Number(r.interest), fees: Number(r.fees), occurrence: Number(r.occurrence) })))
      if (page.length < 1000) break
    }
  }
  const keyOf = (r: (typeof stored)[number]) => `${ledgerKey({ loan_id: loan.loan_id, ...r })}|${r.occurrence}`
  const storedKeys = new Set(stored.map(keyOf))
  const lines = numberOccurrences(history.loan_transactions.filter((t) => t.loan_id === loan.loan_id))
  const fresh = lines.filter((t) => !storedKeys.has(`${ledgerKey(t)}|${t.occurrence}`))
  const fileKeys = new Set(lines.map((t) => `${ledgerKey(t)}|${t.occurrence}`))
  const extraStored = stored.filter((r) => !fileKeys.has(keyOf(r))).length
  const projected = balanceAsOf(loan.opening_balance, [...stored, ...fresh], history.as_of)
  const stated = history.stated_balances_usd[loan.loan_id]!
  plans.push({ loan, inFile: lines.length, alreadyStored: lines.length - fresh.length, fresh, projected, stated, extraStored })
  if (Math.abs(projected - stated) >= 0.005) ok = false
}

console.log(`Workbook: ${history.source_file} (snapshot as of ${history.as_of})${dryRun ? '   [dry run: nothing will be written]' : ''}`)
for (const p of plans) {
  const dates = p.fresh.map((f) => f.date).sort()
  console.log(`\n${p.loan.name} (${p.loan.loan_id})`)
  console.log(`  lines in file ${p.inFile}: ${p.alreadyStored} already stored, ${p.fresh.length} new${dates.length ? ` (${dates[0]} to ${dates[dates.length - 1]})` : ''}`)
  if (p.extraStored > 0) console.log(`  note: ${p.extraStored} stored line(s) are not in this file (later statements or other uploads); they are kept`)
  const matches = Math.abs(p.projected - p.stated) < 0.005
  console.log(`  balance at ${history.as_of}: ledger would be $${money(p.projected)}, workbook says $${money(p.stated)}  ->  ${matches ? 'MATCH' : `MISMATCH (off by $${money(p.projected - p.stated)})`}`)
}

if (!ok && !values.force) {
  console.error('\nThe ledger does not reconcile with the workbook, so nothing was written. Check for stored lines dated on or before the snapshot that this workbook lacks, then re-run (or use --force).')
  process.exit(1)
}
if (dryRun) {
  console.log(`\nDry run complete: ${plans.reduce((a, p) => a + p.fresh.length, 0)} new line(s) would be added.${ok ? '' : ' (does not reconcile)'}`)
  process.exit(ok ? 0 : 1)
}

// ---- write
let added = 0
for (const p of plans) {
  const id = loanIds.get(p.loan.loan_id)!
  for (let i = 0; i < p.fresh.length; i += 500) {
    must('loan_transactions', await admin.from('loan_transactions').insert(p.fresh.slice(i, i + 500).map((t) => ({ household_id, loan_id: id, date: t.date, description: t.description, principal: t.principal, interest: t.interest, fees: t.fees, occurrence: t.occurrence }))).select('id'))
  }
  added += p.fresh.length
  // Log it once per file and loan (a re-run that adds nothing is not logged again).
  const logged = must('loan_imports', await admin.from('loan_imports').select('id').eq('loan_id', id).eq('file_hash', history.source_sha256).limit(1))
  if (p.fresh.length > 0 || logged.length === 0) {
    const periodDates = history.loan_transactions.filter((t) => t.loan_id === p.loan.loan_id).map((t) => t.date).sort()
    must(
      'loan_imports',
      await admin
        .from('loan_imports')
        .insert({
          household_id,
          loan_id: id,
          file_name: history.source_file,
          file_hash: history.source_sha256,
          row_count: p.inFile,
          inserted_count: p.fresh.length,
          skipped_count: p.alreadyStored,
          period_start: periodDates[0] ?? null,
          period_end: periodDates[periodDates.length - 1] ?? null,
          statement_balance: p.stated,
          ledger_balance: p.projected,
        })
        .select('id'),
    )
  }
}
console.log(`\nDone: ${added} new line(s) added.${ok ? ' Ledger reconciles with the workbook.' : ' Written with --force although it does not reconcile.'}`)
