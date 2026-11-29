import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { existingLoanKeys, useImportLoanStatement, useLoanImports } from '@/lib/data'
import {
  applyLoanMapping,
  loanLabel,
  storedKey,
  suggestLoanMapping,
  summariseLoanLines,
  withOccurrence,
  type LoanStatementMapping,
} from '@/lib/loan-statement'
import { detectHeaderRow, fileHash, readStatement, type DateFormat } from '@/lib/statement-csv'
import { money } from '@/lib/money'
import { Money, Num } from '@/components/ui/money'

export interface LoanForUpload {
  id: string
  name: string
  currency: string
  opening_balance: number
  statement_mapping: unknown
  loan_number?: string | null
}
export interface LedgerLine {
  loan_id: string
  date: string
  principal: number
  interest: number
  fees: number
}

interface UploadedFile {
  id: string
  name: string
  text: string
}

const FORMATS: [DateFormat, string][] = [
  ['dmy', 'DD/MM/YYYY'],
  ['mdy', 'MM/DD/YYYY'],
  ['iso', 'YYYY-MM-DD'],
  ['dmy_text', '05 Nov 2026'],
]

function MappingEditor({ headers, mapping, onChange }: { headers: string[]; mapping: LoanStatementMapping; onChange: (m: LoanStatementMapping) => void }) {
  const patch = (p: Partial<LoanStatementMapping>) => onChange({ ...mapping, ...p })
  const without = (k: 'principal' | 'interest' | 'fees' | 'loan' | 'total' | 'balance'): LoanStatementMapping => {
    const copy: Partial<LoanStatementMapping> = { ...mapping }
    delete copy[k]
    return copy as LoanStatementMapping
  }
  const required = (label: string, value: string, set: (v: string) => void) => (
    <Field label={label}>
      <Select aria-label={label} value={headers.includes(value) ? value : ''} onChange={(e) => set(e.target.value)}>
        {!headers.includes(value) && <option value="">Choose…</option>}
        {headers.map((h) => (
          <option key={h}>{h}</option>
        ))}
      </Select>
    </Field>
  )
  const optional = (label: string, key: 'principal' | 'interest' | 'fees' | 'loan' | 'total' | 'balance') => (
    <Field label={label}>
      <Select aria-label={label} value={mapping[key] ?? ''} onChange={(e) => onChange(e.target.value === '' ? without(key) : { ...mapping, [key]: e.target.value })}>
        <option value="">(none)</option>
        {headers.map((h) => (
          <option key={h}>{h}</option>
        ))}
      </Select>
    </Field>
  )
  const flip = (k: 'principal' | 'interest' | 'fees', label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={mapping.flip[k]} onChange={(e) => patch({ flip: { ...mapping.flip, [k]: e.target.checked } })} />
      {label}
    </label>
  )
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Heading row (line number)">
          <Input aria-label="Heading row" inputMode="numeric" value={mapping.headerRow} onChange={(e) => patch({ headerRow: Math.max(1, Number(e.target.value) || 1) })} />
        </Field>
        {required('Date column', mapping.date, (v) => patch({ date: v }))}
        <Field label="Date format">
          <Select aria-label="Date format" value={mapping.dateFormat} onChange={(e) => patch({ dateFormat: e.target.value as DateFormat })}>
            {FORMATS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        {required('Description column', mapping.description, (v) => patch({ description: v }))}
        {optional('Principal column', 'principal')}
        {optional('Interest column', 'interest')}
        {optional('Fees column', 'fees')}
        {optional('Loan column (optional)', 'loan')}
        {optional('Total column (optional check)', 'total')}
        {optional('Balance column (optional)', 'balance')}
      </div>
      <fieldset className="text-sm">
        <legend className="mb-1 font-medium text-slate-700">Signs: repayments must end up negative, disbursements and charges positive</legend>
        <div className="flex flex-wrap gap-4">
          {flip('principal', 'Flip principal')}
          {flip('interest', 'Flip interest')}
          {flip('fees', 'Flip fees')}
        </div>
        <label className="mt-2 flex max-w-md flex-col gap-1">
          <span>Or negate every line whose description contains (comma-separated)</span>
          <Input aria-label="Negate lines containing" value={mapping.negateWhen ?? ''} placeholder="e.g. payment, reversal" onChange={(e) => patch({ negateWhen: e.target.value })} />
        </label>
      </fieldset>
    </div>
  )
}

function FileCard({
  file,
  loans,
  ledger,
  loanId,
  onLoan,
  mapping,
  onMapping,
  register,
}: {
  file: UploadedFile
  loans: LoanForUpload[]
  ledger: LedgerLine[]
  loanId: string
  onLoan: (id: string) => void
  mapping: LoanStatementMapping | undefined
  onMapping: (m: LoanStatementMapping) => void
  register: (id: string, run: (() => Promise<string>) | null) => void
}) {
  const importer = useImportLoanStatement()
  const history = useLoanImports()
  const [stated, setStated] = useState('')
  const [hash, setHash] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<{ key: string; keys: Set<string> } | null>(null)

  const loan = loans.find((l) => l.id === loanId)
  const refs = useMemo(() => loans.map((l) => ({ id: l.id, name: l.name, loan_number: l.loan_number })), [loans])
  const read = useMemo(() => (mapping ? readStatement(file.text, mapping.headerRow) : null), [file.text, mapping])
  const mapped = useMemo(() => (read && mapping ? applyLoanMapping(read, mapping, refs, loanId || null) : null), [read, mapping, refs, loanId])
  const lines = useMemo(() => (mapped ? withOccurrence(mapped.rows) : []), [mapped])
  const summary = useMemo(() => (mapped ? summariseLoanLines(mapped.rows) : null), [mapped])
  const loanIdsInFile = useMemo(() => [...new Set(lines.map((l) => l.loan_id))], [lines])

  useEffect(() => {
    void fileHash(file.text).then(setHash)
  }, [file.text])
  const dupFile = Boolean(hash && history.data?.some((i) => i.file_hash === hash))

  const key = summary?.from && summary.to ? `${loanIdsInFile.join(',')}|${summary.from}|${summary.to}|${done ?? ''}` : null
  useEffect(() => {
    if (!key || !summary?.from || !summary.to) return
    let live = true
    void Promise.all(loanIdsInFile.map((id) => existingLoanKeys(id, summary.from!, summary.to!))).then((sets) => live && setLoaded({ key, keys: new Set(sets.flatMap((s) => [...s])) }))
    return () => {
      live = false
    }
  }, [key, loanIdsInFile, summary?.from, summary?.to])
  const existing = loaded && loaded.key === key ? loaded.keys : null
  const fresh = existing ? lines.filter((l) => !existing.has(storedKey(l))) : null

  // The loan this statement describes (one loan per file when no loan column is mapped).
  const singleLoanId = loanIdsInFile.length === 1 ? loanIdsInFile[0]! : null
  const singleLoan = loans.find((l) => l.id === singleLoanId)
  const statedNumber = stated.trim() === '' ? null : Number(stated)
  const statedValid = statedNumber === null || Number.isFinite(statedNumber)
  // Ledger balance at the end of the statement once these lines are in: opening + stored lines up to then + new lines.
  const ledgerAtEnd =
    singleLoan && summary?.to && fresh
      ? money(singleLoan.opening_balance)
          .plus(ledger.filter((t) => t.loan_id === singleLoan.id && t.date <= summary.to!).reduce((a, t) => a.plus(t.principal).plus(t.interest).plus(t.fees), money(0)))
          .plus(fresh.filter((l) => l.loan_id === singleLoan.id && l.date <= summary.to!).reduce((a, l) => a.plus(l.principal).plus(l.interest).plus(l.fees), money(0)))
      : null
  const difference = ledgerAtEnd && statedNumber !== null && statedValid ? ledgerAtEnd.minus(statedNumber) : null

  const canImport = Boolean(mapped && mapped.rows.length > 0 && mapped.errors.length === 0 && loanIdsInFile.length > 0 && statedValid && !importer.isPending && done === null && fresh && fresh.length > 0)

  const run = async (): Promise<string> => {
    if (!mapped || !summary || !mapping) throw new Error('Not ready')
    // Re-read what is stored right now: an earlier file in the same batch may have added overlapping lines.
    const stored = new Set<string>()
    for (const id of loanIdsInFile) for (const k of await existingLoanKeys(id, summary.from!, summary.to!)) stored.add(k)
    let added = 0
    for (const id of loanIdsInFile) {
      const mine = lines.filter((l) => l.loan_id === id)
      const rows = mine.filter((l) => !stored.has(storedKey(l))).map((l) => ({ date: l.date, description: l.description, principal: l.principal, interest: l.interest, fees: l.fees, occurrence: l.occurrence }))
      const target = loans.find((l) => l.id === id)
      const statedHere = id === singleLoanId ? statedNumber : null
      const ledgerHere =
        target && summary.to
          ? money(target.opening_balance)
              .plus(ledger.filter((t) => t.loan_id === id && t.date <= summary.to!).reduce((a, t) => a.plus(t.principal).plus(t.interest).plus(t.fees), money(0)))
              .plus(rows.filter((r) => r.date <= summary.to!).reduce((a, r) => a.plus(r.principal).plus(r.interest).plus(r.fees), money(0)))
              .toNumber()
          : null
      await importer.mutateAsync({
        loanId: id,
        fileName: file.name,
        fileHash: hash,
        rows,
        totalRows: mine.length,
        periodStart: summary.from,
        periodEnd: summary.to,
        statementBalance: statedHere,
        ledgerBalance: ledgerHere,
        mapping: mapping as never,
      })
      added += rows.length
    }
    const msg = `${added} new, ${lines.length - added} already stored`
    setDone(msg)
    return msg
  }
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })
  useEffect(() => {
    register(file.id, canImport ? () => runRef.current() : null)
    return () => register(file.id, null)
  }, [canImport, file.id, register])

  const currency = (singleLoan ?? loan)?.currency.trim() ?? 'USD'
  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h3 className="font-semibold">{file.name}</h3>
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium text-slate-700">Loan</span>
          <Select aria-label={`Loan for ${file.name}`} className="w-56" value={loanId} onChange={(e) => onLoan(e.target.value)}>
            <option value="">{mapping?.loan ? 'From the loan column' : 'Choose a loan…'}</option>
            {loans.map((l) => (
              <option key={l.id} value={l.id}>
                {loanLabel(l)}
              </option>
            ))}
          </Select>
        </label>
      </div>
      {dupFile && <p className="mb-2 rounded-md bg-amber-50 p-2 text-sm text-amber-900" role="status">This exact file was imported before. Importing again adds nothing new.</p>}

      {mapping && read && (
        <>
          <details className="mb-3" open={!loan?.statement_mapping || (mapped?.errors.length ?? 0) > 0}>
            <summary className="cursor-pointer text-sm font-medium">Column mapping {loan?.statement_mapping ? '(saved for this loan)' : '(check it, then import: it is saved for next time)'}</summary>
            <div className="mt-3">
              <MappingEditor headers={read.headers} mapping={mapping} onChange={onMapping} />
            </div>
          </details>

          {mapped && mapped.errors.length > 0 && (
            <div className="mb-3 text-sm text-red-800" role="alert">
              <p>{mapped.errors.length} problem{mapped.errors.length === 1 ? '' : 's'}; nothing is imported until they are fixed (adjust the mapping, or remove the bad lines from the file):</p>
              <ul className="list-disc pl-5">
                {mapped.errors.slice(0, 8).map((m) => (
                  <li key={m}>{m}</li>
                ))}
                {mapped.errors.length > 8 && <li>…and {mapped.errors.length - 8} more</li>}
              </ul>
            </div>
          )}

          {mapped && summary && mapped.rows.length > 0 && (
            <>
              <p className="mb-2 text-sm" role="status">
                {summary.count} lines, {summary.from} to {summary.to}
                {mapped.ignored > 0 ? ` (${mapped.ignored} empty line${mapped.ignored === 1 ? '' : 's'} ignored)` : ''}. Principal <Money value={summary.principal.toString()} currency={currency} />, interest{' '}
                <Money value={summary.interest.toString()} currency={currency} />, fees <Money value={summary.fees.toString()} currency={currency} />.{' '}
                {fresh === null ? 'Checking what is already stored…' : <strong>{fresh.length} new, {summary.count - fresh.length} already stored.</strong>}
              </p>
              <table className="mb-3 w-full max-w-3xl text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1">Date</th>
                    <th className="py-1">Description</th>
                    <th className="py-1 text-right">Principal</th>
                    <th className="py-1 text-right">Interest</th>
                    <th className="py-1 text-right">Fees</th>
                  </tr>
                </thead>
                <tbody>
                  {mapped.rows.slice(0, 5).map((r) => (
                    <tr key={r.line} className="border-t border-slate-100">
                      <td className="py-1">{r.date}</td>
                      <td className="py-1">{r.description}</td>
                      <td className="py-1 text-right"><Num value={r.principal} /></td>
                      <td className="py-1 text-right"><Num value={r.interest} /></td>
                      <td className="py-1 text-right"><Num value={r.fees} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mb-3 text-xs text-slate-500">Repayments should be negative; disbursements, interest and fees positive. If not, use the sign options in the mapping.</p>

              <div className="flex flex-wrap items-end gap-3">
                {singleLoan && (
                  <Field label={`Balance the statement shows at ${summary.to} (${currency}, optional)`}>
                    <Input aria-label="Statement balance" className="w-64" inputMode="decimal" value={stated} placeholder="to check the ledger against" onChange={(e) => setStated(e.target.value)} />
                  </Field>
                )}
                <Button disabled={!canImport} onClick={() => void run().catch(() => undefined)}>
                  Import {fresh?.length ?? summary.count} line{fresh?.length === 1 ? '' : 's'}
                </Button>
              </div>
              {ledgerAtEnd && (
                <p className={`mt-2 text-sm ${difference ? (difference.abs().lt(0.01) ? 'text-green-800' : 'text-red-800') : 'text-slate-600'}`} role="status">
                  Ledger balance at {summary.to} after this import: <strong><Money value={ledgerAtEnd.toString()} currency={currency} /></strong>
                  {difference &&
                    (difference.abs().lt(0.01) ? (
                      ': matches the statement.'
                    ) : (
                      <>
                        : differs from the statement by <Money value={difference.toString()} currency={currency} />. Check for missing lines or a wrong sign before relying on the balance.
                      </>
                    ))}
                </p>
              )}
              {!statedValid && <p className="mt-1 text-sm text-red-800">Enter the balance as a number.</p>}
            </>
          )}
          <ErrorNote error={importer.error} />
          {done && <p className="mt-2 text-sm text-green-800" role="status">Imported: {done}.</p>}
        </>
      )}
    </Card>
  )
}

export function LoanStatements({ loans, ledger }: { loans: LoanForUpload[]; ledger: LedgerLine[] }) {
  const history = useLoanImports()
  const [files, setFiles] = useState<UploadedFile[]>([])
  const [assign, setAssign] = useState<Record<string, string>>({})
  const [mappings, setMappings] = useState<Record<string, LoanStatementMapping>>({})
  const [bulk, setBulk] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const runners = useRef(new Map<string, (() => Promise<string>) | null>())
  const register = useCallback((id: string, run: (() => Promise<string>) | null) => {
    runners.current.set(id, run)
  }, [])

  const mappingFor = (loanId: string, file: UploadedFile): LoanStatementMapping => {
    const saved = loans.find((l) => l.id === loanId)?.statement_mapping as LoanStatementMapping | null | undefined
    const row = detectHeaderRow(file.text)
    return mappings[`${file.id}`] ?? saved ?? suggestLoanMapping(readStatement(file.text, row), row)
  }

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(e.target.files ?? [])]
    const loaded = await Promise.all(chosen.map(async (f, i) => ({ id: `${Date.now()}-${i}-${f.name}`, name: f.name, text: await f.text() })))
    setFiles((cur) => [...cur, ...loaded])
    setAssign((cur) => {
      const next = { ...cur }
      for (const f of loaded) {
        const n = f.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ')
        const hit = loans.find((l) => n.includes(l.name.toLowerCase().replace(/[^a-z0-9]+/g, ' '))) ?? loans.find((l) => n.includes(l.name.toLowerCase().replace(/^.*(loan \d+)$/, '$1')))
        if (hit) next[f.id] = hit.id
      }
      return next
    })
    e.target.value = ''
  }

  const importAll = async () => {
    setBusy(true)
    const out: string[] = []
    for (const [id, run] of runners.current) {
      if (!run) continue
      const name = files.find((f) => f.id === id)?.name
      try {
        out.push(`${name}: ${await run()}`)
      } catch (err) {
        out.push(`${name}: failed (${err instanceof Error ? err.message : 'error'})`)
      }
    }
    setBulk(out.length ? out.join('. ') : 'Nothing was ready to import.')
    setBusy(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <h2 className="mb-1 font-semibold">Upload loan statements (CSV)</h2>
        <p className="mb-3 text-sm text-slate-600">
          Choose one or several statement files. Each needs separate principal, interest and fees columns, the same breakdown as the workbook&apos;s Loan Transactions tab (a payment is
          often split between interest and principal, which cannot be worked out from a single amount). Heading row, columns and date format are detected and saved per loan. Statements may
          overlap: lines already stored are skipped, but two identical lines on one day are both kept. If you can, enter the balance the statement shows and the app checks its ledger against it.
        </p>
        <input type="file" multiple accept=".csv,text/csv" aria-label="Loan statement files" onChange={(e) => void onFiles(e)} className="text-sm" />
        {files.length > 1 && (
          <div className="mt-3 flex items-center gap-3">
            <Button variant="outline" disabled={busy} onClick={() => void importAll()}>
              Import all ready files
            </Button>
            <Button variant="ghost" onClick={() => { setFiles([]); setBulk(null) }}>
              Clear files
            </Button>
          </div>
        )}
        {bulk && <p className="mt-2 text-sm" role="status">{bulk}</p>}
      </Card>

      {files.map((f) => {
        const lid = assign[f.id] ?? ''
        return (
          <FileCard
            key={f.id}
            file={f}
            loans={loans}
            ledger={ledger}
            loanId={lid}
            onLoan={(id) => setAssign((cur) => ({ ...cur, [f.id]: id }))}
            mapping={mappingFor(lid, f)}
            onMapping={(next) => setMappings((cur) => ({ ...cur, [f.id]: next }))}
            register={register}
          />
        )
      })}

      {(history.data ?? []).length > 0 && (
        <Card className="overflow-x-auto">
          <h2 className="mb-2 font-semibold">Recent loan statement imports</h2>
          <table className="w-full min-w-[44rem] text-sm tabular-nums">
            <thead>
              <tr className="text-left text-slate-600">
                <th className="py-1">When</th>
                <th className="py-1">File</th>
                <th className="py-1">Loan</th>
                <th className="py-1">Period</th>
                <th className="py-1 text-right">New</th>
                <th className="py-1 text-right">Skipped</th>
                <th className="py-1 text-right">Ledger vs statement</th>
              </tr>
            </thead>
            <tbody>
              {history.data!.map((i) => {
                const diff = i.statement_balance !== null && i.ledger_balance !== null ? i.ledger_balance - i.statement_balance : null
                return (
                  <tr key={i.id} className="border-t border-slate-100">
                    <td className="py-1">{i.imported_at.slice(0, 16).replace('T', ' ')}</td>
                    <td className="py-1">{i.file_name}</td>
                    <td className="py-1">{(() => { const l = loans.find((x) => x.id === i.loan_id); return l ? loanLabel(l) : '—' })()}</td>
                    <td className="py-1">{i.period_start ?? '—'} to {i.period_end ?? '—'}</td>
                    <td className="py-1 text-right">{i.inserted_count}</td>
                    <td className="py-1 text-right">{i.skipped_count}</td>
                    <td className={`py-1 text-right ${diff === null ? 'text-slate-400' : Math.abs(diff) < 0.01 ? 'text-green-800' : 'text-red-800'}`}>
                      {diff === null ? 'not checked' : Math.abs(diff) < 0.01 ? 'matches' : <>off by <Num value={diff} /></>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}
