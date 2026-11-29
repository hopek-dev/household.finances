import { PageHeader, PageTabs, usePageTab } from '@/components/page'
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ErrorNote, Field, Select } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  existingStatementIds,
  useAccounts,
  useAddStatementSource,
  useImportStatement,
  useRates,
  useRules,
  useSaveMapping,
  useStatementImports,
  useStatementSources,
  syncedCardRows,
} from '@/lib/data'
import { categorise, type RuleRow } from '@/lib/finance'
import { alreadyStored, isCardPayment, type MatchRow } from '../../supabase/functions/_shared/cardMatch'
import {
  applyMapping,
  detectHeaderRow,
  fileHash,
  fitDateFormat,
  readStatement,
  suggestMapping,
  summariseStatement,
  withExternalIds,
  type DateFormat,
  type StatementMapping,
} from '@/lib/statement-csv'

import { Money } from '@/components/ui/money'

type Source = NonNullable<ReturnType<typeof useStatementSources>['data']>[number]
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

function AddSource({ sources }: { sources: Source[] }) {
  const add = useAddStatementSource()
  const [name, setName] = useState('')
  const [kind, setKind] = useState<'credit_card' | 'wise' | 'bank'>('credit_card')
  const [owner, setOwner] = useState<'Hope' | 'Vanessa' | 'Joint'>('Joint')
  const [currency, setCurrency] = useState('GBP')
  const ok = name.trim() !== '' && /^[A-Za-z]{3}$/.test(currency)
  return (
    <Card>
      <h2 className="mb-1 font-semibold">Add a card or account</h2>
      <p className="mb-3 text-sm text-slate-600">
        Each card or Wise balance you will upload statements for. A credit card is tracked as a liability (the amount you owe); Wise and bank accounts as cash. Wise keeps one balance per
        currency, so add one entry per currency you want.
      </p>
      <form
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ok) return
          const submitted = name
          // Clear the field only if the person has not started typing the next one.
          add.mutate({ name: name.trim(), kind, owner, currency: currency.toUpperCase() }, { onSuccess: () => setName((cur) => (cur === submitted ? '' : cur)) })
        }}
      >
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Amex Gold" />
        </Field>
        <Field label="Type">
          <Select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="credit_card">Credit card</option>
            <option value="wise">Wise balance</option>
            <option value="bank">Other bank account</option>
          </Select>
        </Field>
        <Field label="Owner">
          <Select value={owner} onChange={(e) => setOwner(e.target.value as typeof owner)}>
            {['Hope', 'Vanessa', 'Joint'].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="Currency">
          <Input value={currency} maxLength={3} onChange={(e) => setCurrency(e.target.value)} />
        </Field>
        <div className="flex items-end">
          <Button type="submit" disabled={!ok || add.isPending}>
            Add
          </Button>
        </div>
      </form>
      <ErrorNote error={add.error} />
      {sources.length > 0 && (
        <ul aria-label="Your cards and accounts" className="mt-3 flex flex-wrap gap-2 text-sm">
          {sources.map((s) => (
            <li key={s.id} className="rounded-md bg-slate-100 px-2 py-1">
              {s.name} <span className="text-xs text-slate-500">{s.kind.replace('_', ' ')}{s.mapping ? ', columns saved' : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/** The statement lines not yet stored: neither uploaded before, nor already brought in by the card sync. */
function notStored<T extends MatchRow & { external_id: string }>(txns: T[], ids: Set<string>, synced: MatchRow[]): T[] {
  const unknown = txns.filter((t) => !ids.has(t.external_id))
  const covered = alreadyStored(unknown, synced)
  return unknown.filter((_, i) => !covered.has(i))
}

/** A copy of the object without one key. */
const omit = <T extends object, K extends keyof T>(o: T, k: K): Omit<T, K> => Object.fromEntries(Object.entries(o).filter(([key]) => key !== k)) as Omit<T, K>

function MappingEditor({ headers, mapping, onChange }: { headers: string[]; mapping: StatementMapping; onChange: (m: StatementMapping) => void }) {
  const pick = (label: string, value: string | undefined, set: (v: string | undefined) => void, optional = false) => (
    <Field label={label}>
      <Select aria-label={label} value={value ?? ''} onChange={(e) => set(e.target.value === '' ? undefined : e.target.value)}>
        {optional && <option value="">(none)</option>}
        {!optional && !headers.includes(value ?? '') && <option value="">Choose…</option>}
        {headers.map((h) => (
          <option key={h}>{h}</option>
        ))}
      </Select>
    </Field>
  )
  const patch = (p: Partial<StatementMapping>) => onChange({ ...mapping, ...p })
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="Heading row (line number)">
        <Input aria-label="Heading row" inputMode="numeric" value={mapping.headerRow} onChange={(e) => patch({ headerRow: Math.max(1, Number(e.target.value) || 1) })} />
      </Field>
      {pick('Date column', mapping.date, (v) => patch({ date: v ?? '' }))}
      <Field label="Date format">
        <Select aria-label="Date format" value={mapping.dateFormat} onChange={(e) => patch({ dateFormat: e.target.value as DateFormat })}>
          {FORMATS.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      {pick('Description column', mapping.description, (v) => patch({ description: v ?? '' }))}
      <Field label="Amounts are in">
        <Select aria-label="Amount layout" value={mapping.amountMode} onChange={(e) => patch({ amountMode: e.target.value as 'single' | 'split' })}>
          <option value="single">one column (signed)</option>
          <option value="split">separate money out / money in columns</option>
        </Select>
      </Field>
      {mapping.amountMode === 'single' ? (
        <>
          {pick('Amount column', mapping.amount, (v) => patch(v ? { amount: v } : {}))}
          <label className="flex items-end gap-2 pb-2 text-sm">
            <input type="checkbox" checked={mapping.spendIsPositive} onChange={(e) => patch({ spendIsPositive: e.target.checked })} />
            Purchases are shown as positive numbers
          </label>
        </>
      ) : (
        <>
          {pick('Money out column', mapping.debit, (v) => patch(v ? { debit: v } : {}))}
          {pick('Money in column', mapping.credit, (v) => patch(v ? { credit: v } : {}))}
        </>
      )}
      {pick('Unique id column (optional)', mapping.reference, (v) => onChange(v ? { ...mapping, reference: v } : omit(mapping, 'reference') as StatementMapping), true)}
      {pick('Balance column (optional)', mapping.balance, (v) => onChange(v ? { ...mapping, balance: v } : omit(mapping, 'balance') as StatementMapping), true)}
      {pick('Currency column (optional)', mapping.currency, (v) => onChange(v ? { ...mapping, currency: v } : omit(mapping, 'currency') as StatementMapping), true)}
    </div>
  )
}

function FileCard({
  file,
  sources,
  sourceId,
  onSource,
  mapping,
  onMapping,
  rules,
  register,
}: {
  file: UploadedFile
  sources: Source[]
  sourceId: string
  onSource: (id: string) => void
  mapping: StatementMapping | undefined
  onMapping: (m: StatementMapping) => void
  rules: RuleRow[]
  register: (id: string, run: (() => Promise<string>) | null) => void
}) {
  const accounts = useAccounts()
  const { rates } = useRates()
  const importer = useImportStatement()
  const saveMapping = useSaveMapping()
  const [closing, setClosing] = useState('')
  const [hash, setHash] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const [loaded, setLoaded] = useState<{ key: string; ids: Set<string>; synced: MatchRow[] } | null>(null)
  const imports = useStatementImports()

  const source = sources.find((s) => s.id === sourceId)
  const account = accounts.data?.find((a) => a.id === source?.account_id)
  const read = useMemo(() => (mapping ? readStatement(file.text, mapping.headerRow) : null), [file.text, mapping])
  const mapped = useMemo(() => (read && mapping ? applyMapping(read, mapping) : null), [read, mapping])
  const txns = useMemo(() => (mapped && source ? withExternalIds(mapped.rows, source.account_id) : []), [mapped, source])
  const summary = useMemo(() => (mapped ? summariseStatement(mapped.rows) : null), [mapped])

  useEffect(() => {
    void fileHash(file.text).then(setHash)
  }, [file.text])
  const dupFile = Boolean(hash && imports.data?.some((i) => i.source_id === sourceId && i.file_hash === hash))
  // What is already stored for this account and period; refreshed after an import (`done`).
  const existingKey = source && summary?.from && summary.to ? `${source.account_id}|${summary.from}|${summary.to}|${done ?? ''}` : null
  useEffect(() => {
    if (!source || !summary?.from || !summary.to || !existingKey) return
    let live = true
    void Promise.all([existingStatementIds(source.account_id, summary.from, summary.to), syncedCardRows(source.account_id, summary.from, summary.to)]).then(
      ([ids, synced]) => live && setLoaded({ key: existingKey, ids, synced }),
    )
    return () => {
      live = false
    }
  }, [existingKey, source, summary?.from, summary?.to])
  const existing = loaded && loaded.key === existingKey ? loaded : null

  const newCount = existing ? notStored(txns, existing.ids, existing.synced).length : null
  const canImport = Boolean(source && account && mapped && mapped.rows.length > 0 && mapped.errors.length === 0 && !importer.isPending && done === null)
  const rate = account ? rates[account.currency.trim()]?.rate.toNumber() : undefined
  const closingNumber = closing.trim() === '' ? null : Number(closing)
  const closingValid = closingNumber === null || (Number.isFinite(closingNumber) && rate !== undefined)

  const run = async (): Promise<string> => {
    if (!source || !account || !mapped || !summary || !closingValid) throw new Error('Not ready')
    // Re-check what is stored right now: an earlier file in the same batch may have added overlapping rows.
    const [ids, synced] = await Promise.all([existingStatementIds(source.account_id, summary.from!, summary.to!), syncedCardRows(source.account_id, summary.from!, summary.to!)])
    const rows = notStored(txns, ids, synced)
      .map((t) => {
        const c = categorise({ description: t.description, merchant: null, monzo_category: null }, rules)
        return { external_id: t.external_id, date: t.date, amount: t.amount, currency: t.currency, description: t.description, category_id: c.category_id, is_transfer: c.is_transfer || (c.rule_id === null && source.kind === 'credit_card' && isCardPayment(t)) }
      })
    await importer.mutateAsync({
      sourceId: source.id,
      accountId: source.account_id,
      fileName: file.name,
      fileHash: hash,
      rows,
      totalRows: txns.length,
      periodStart: summary.from,
      periodEnd: summary.to,
      closingBalance: closingNumber,
      fxRateToGbp: rate ?? 1,
      accountCurrency: account.currency.trim(),
    })
    if (mapping) await saveMapping.mutateAsync({ id: source.id, mapping: mapping as never })
    const msg = `${rows.length} new, ${txns.length - rows.length} already stored`
    setDone(msg)
    return msg
  }
  const runRef = useRef(run)
  useEffect(() => {
    runRef.current = run
  })
  useEffect(() => {
    register(file.id, canImport && closingValid ? () => runRef.current() : null)
    return () => register(file.id, null)
  }, [canImport, closingValid, file.id, register])

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h3 className="font-semibold">{file.name}</h3>
        <label className="flex items-center gap-2 text-sm">
          <span className="font-medium text-slate-700">Belongs to</span>
          <Select aria-label={`Account for ${file.name}`} className="w-56" value={sourceId} onChange={(e) => onSource(e.target.value)}>
            <option value="">Choose a card or account…</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </label>
      </div>

      {!source && <p className="text-sm text-slate-600">Choose which card or account this statement is for.</p>}
      {dupFile && <p className="mb-2 rounded-md bg-amber-50 p-2 text-sm text-amber-900" role="status">This exact file was imported before. Importing again adds nothing new.</p>}

      {source && mapping && read && (
        <>
          <details className="mb-3" open={!source.mapping || (mapped?.errors.length ?? 0) > 0}>
            <summary className="cursor-pointer text-sm font-medium">Column mapping {source.mapping ? '(saved for this card)' : '(check it, then import: it is saved for next time)'}</summary>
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
                {summary.count} transactions, {summary.from} to {summary.to}. Money in <Money value={summary.moneyIn.toString()} currency={account?.currency.trim() ?? 'GBP'} />, money out{' '}
                <Money value={summary.moneyOut.toString()} currency={account?.currency.trim() ?? 'GBP'} />.{' '}
                {newCount === null ? 'Checking what is already stored…' : <strong>{newCount} new, {summary.count - newCount} already stored.</strong>}
              </p>
              <table className="mb-3 w-full max-w-2xl text-sm tabular-nums">
                <tbody>
                  {mapped.rows.slice(0, 5).map((r) => (
                    <tr key={r.line} className="border-t border-slate-100">
                      <td className="py-1 pr-3">{r.date}</td>
                      <td className="py-1 pr-3">{r.description}</td>
                      <td className="py-1 text-right"><Money value={r.amount} currency={r.currency} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mb-3 text-xs text-slate-500">Spending shows as negative and money in as positive. If the signs look the wrong way round, change &quot;Purchases are shown as positive numbers&quot; in the mapping.</p>

              <div className="flex flex-wrap items-end gap-3">
                <Field label={source.kind === 'credit_card' ? 'Balance owed at statement end (optional)' : 'Closing balance (optional)'}>
                  <Input
                    aria-label="Closing balance"
                    className="w-56"
                    inputMode="decimal"
                    value={closing}
                    placeholder={summary.lastBalance !== null ? String(summary.lastBalance) : 'e.g. 1234.56'}
                    onChange={(e) => setClosing(e.target.value)}
                  />
                </Field>
                <Button disabled={!canImport || !closingValid} onClick={() => void run().catch(() => undefined)}>
                  Import {newCount ?? summary.count} transaction{newCount === 1 ? '' : 's'}
                </Button>
              </div>
              {!closingValid && <p className="mt-1 text-sm text-red-800">Enter a number, and add an FX rate for {account?.currency} first.</p>}
            </>
          )}
          <ErrorNote error={importer.error ?? saveMapping.error} />
          {done && <p className="mt-2 text-sm text-green-800" role="status">Imported: {done}.</p>}
        </>
      )}
    </Card>
  )
}

const TABS = [
  { key: 'upload', label: 'Upload' },
  { key: 'accounts', label: 'Cards and accounts' },
  { key: 'history', label: 'Import history' },
] as const

export function Statements() {
  const [tab, setTab] = usePageTab(TABS)
  const sources = useStatementSources()
  const rules = useRules()
  const imports = useStatementImports()
  const [files, setFiles] = useState<UploadedFile[]>([])
  const [assign, setAssign] = useState<Record<string, string>>({})
  const [mappings, setMappings] = useState<Record<string, StatementMapping>>({})
  const [bulk, setBulk] = useState<string | null>(null)
  const [bulkBusy, setBulkBusy] = useState(false)
  const runners = useRef(new Map<string, (() => Promise<string>) | null>())
  const register = useCallback((id: string, run: (() => Promise<string>) | null) => {
    runners.current.set(id, run)
  }, [])

  const error = sources.error ?? rules.error ?? imports.error
  if (sources.isLoading || rules.isLoading) return <p>Loading…</p>
  if (error) return <ErrorNote error={error} />
  const list = sources.data ?? []

  const mappingFor = (sourceId: string, file: UploadedFile): StatementMapping | undefined => {
    const src = list.find((s) => s.id === sourceId)
    if (!src) return undefined
    // What the person has just chosen is kept as it is; a remembered or suggested date format is checked against the file.
    if (mappings[sourceId]) return mappings[sourceId]
    const header = detectHeaderRow(file.text)
    const m = (src.mapping as StatementMapping | null) ?? suggestMapping(readStatement(file.text, header), header)
    return fitDateFormat(readStatement(file.text, m.headerRow), m)
  }

  const onFiles = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = [...(e.target.files ?? [])]
    const loaded = await Promise.all(chosen.map(async (f, i) => ({ id: `${Date.now()}-${i}-${f.name}`, name: f.name, text: await f.text() })))
    setFiles((cur) => [...cur, ...loaded])
    // Pre-select the account when its name appears in the file name ("amex-gold-nov.csv").
    setAssign((cur) => {
      const next = { ...cur }
      for (const f of loaded) {
        const n = f.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ')
        const hit = list.find((s) => n.includes(s.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ')))
        if (hit) next[f.id] = hit.id
      }
      return next
    })
    e.target.value = ''
  }

  const importAll = async () => {
    setBulkBusy(true)
    const out: string[] = []
    for (const [id, run] of runners.current) {
      if (!run) continue
      const f = files.find((x) => x.id === id)
      try {
        out.push(`${f?.name}: ${await run()}`)
      } catch (err) {
        out.push(`${f?.name}: failed (${err instanceof Error ? err.message : 'error'})`)
      }
    }
    setBulk(out.length ? out.join('. ') : 'Nothing was ready to import.')
    setBulkBusy(false)
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Statements" description="Upload card and Wise CSV statements. Overlaps are safe: anything already stored is skipped." />




      <PageTabs tabs={TABS} active={tab} onChange={setTab} label="Statement views">
        {tab === 'upload' && (
          <>
          <Card>
            <h2 className="mb-2 font-semibold">Upload statements</h2>
            {list.length === 0 ? (
              <p className="text-sm text-slate-600">Add a card or account on the “Cards and accounts” tab first.</p>
            ) : (
              <>
                <input type="file" multiple accept=".csv,text/csv" aria-label="Statement files" onChange={(e) => void onFiles(e)} className="text-sm" />
                {files.length > 1 && (
                  <div className="mt-3 flex items-center gap-3">
                    <Button variant="outline" disabled={bulkBusy} onClick={() => void importAll()}>
                      Import all ready files
                    </Button>
                    <Button variant="ghost" onClick={() => { setFiles([]); setBulk(null) }}>
                      Clear files
                    </Button>
                  </div>
                )}
                {bulk && <p className="mt-2 text-sm" role="status">{bulk}</p>}
              </>
            )}
          </Card>
          {files.map((f) => {
            const sid = assign[f.id] ?? ''
            const m = mappingFor(sid, f)
            return (
              <FileCard
                key={f.id}
                file={f}
                sources={list}
                sourceId={sid}
                onSource={(id) => setAssign((cur) => ({ ...cur, [f.id]: id }))}
                mapping={m}
                onMapping={(next) => setMappings((cur) => ({ ...cur, [sid]: next }))}
                rules={(rules.data ?? []) as RuleRow[]}
                register={register}
              />
            )
          })}

          <Card className="text-sm">
            <h2 className="mb-1 font-semibold">After importing a card</h2>
            <p className="text-slate-600">
              Card purchases count as spending in the budget once they are categorised (add rules on the Transactions page). The payment from your bank to the card is the same money, so mark it as a
              transfer to avoid counting it twice: on Transactions, add a rule such as description contains &quot;PAYMENT RECEIVED&quot; (on the card) and the matching &quot;AMEX&quot; payment
              (on the bank) with the category &quot;Transfer (excluded)&quot;.
            </p>
          </Card>
          </>
        )}
        {tab === 'accounts' && (
          <>
          <AddSource sources={list} />
          </>
        )}
        {tab === 'history' && (
          <>
          {(imports.data ?? []).length > 0 && (
            <Card className="overflow-x-auto">
              <h2 className="mb-2 font-semibold">Recent imports</h2>
              <table className="w-full min-w-[40rem] text-sm tabular-nums">
                <thead>
                  <tr className="text-left text-slate-600">
                    <th className="py-1">When</th>
                    <th className="py-1">File</th>
                    <th className="py-1">Card / account</th>
                    <th className="py-1">Period</th>
                    <th className="py-1 text-right">New</th>
                    <th className="py-1 text-right">Skipped</th>
                  </tr>
                </thead>
                <tbody>
                  {imports.data!.map((i) => (
                    <tr key={i.id} className="border-t border-slate-100">
                      <td className="py-1">{i.imported_at.slice(0, 16).replace('T', ' ')}</td>
                      <td className="py-1">{i.file_name}</td>
                      <td className="py-1">{list.find((s) => s.id === i.source_id)?.name ?? '—'}</td>
                      <td className="py-1">{i.period_start ?? '—'} to {i.period_end ?? '—'}</td>
                      <td className="py-1 text-right">{i.inserted_count}</td>
                      <td className="py-1 text-right">{i.skipped_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
          {(imports.data ?? []).length === 0 && <Card className="text-sm text-slate-500">Nothing imported yet.</Card>}
          </>
        )}
      </PageTabs>
    </div>
  )
}
