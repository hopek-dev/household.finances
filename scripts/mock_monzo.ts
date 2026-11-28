// A local stand-in for Monzo, for testing the connection and sync without a real OAuth client.
// Plays the authorisation page (instantly "approves"), the token endpoint (one-shot refresh tokens, like
// the real one), and the read endpoints the app uses. Records every request. Not for production use.
//
//   node scripts/mock_monzo.ts          (listens on :58998)
//   functions env: MONZO_API_BASE_OVERRIDE=http://host.docker.internal:58998
//                  MONZO_AUTH_BASE_OVERRIDE=http://localhost:58998/   (opened by the browser, so localhost)
//                  MONZO_CLIENT_ID=mock-client MONZO_CLIENT_SECRET=mock-secret
//   MOCK_MONZO_EXPIRES_IN=60 makes access tokens short-lived to exercise the refresh path.
import { createServer } from 'node:http'

const PORT = Number(process.env.MOCK_MONZO_PORT ?? 58998)
const EXPIRES_IN = Number(process.env.MOCK_MONZO_EXPIRES_IN ?? 21600)
const seen: string[] = []

let n = 0
let access = ''
let refresh = ''
const issue = () => {
  n++
  access = `mock-access-${n}`
  refresh = `mock-refresh-${n}`
  return { access_token: access, client_id: 'mock-client', expires_in: EXPIRES_IN, refresh_token: refresh, token_type: 'Bearer', user_id: 'user_mock_1' }
}

const accounts = {
  uk_retail: [{ id: 'acc_mock_current', description: 'Mock Current Account', created: '2026-09-01T09:00:00Z' }],
  uk_retail_joint: [{ id: 'acc_mock_joint', description: 'Mock Joint Account', created: '2026-09-01T09:00:00Z' }],
}
const balances: Record<string, object> = {
  acc_mock_current: { balance: 125050, total_balance: 325050, currency: 'GBP', spend_today: 0 },
  acc_mock_joint: { balance: 900000, total_balance: 900000, currency: 'GBP', spend_today: 0 },
}

interface Tx {
  id: string
  created: string
  amount: number
  currency: string
  description: string
  merchant: string | null
  notes: string
  is_load: boolean
  settled: string
  category: string
  metadata: object
  decline_reason?: string
}
const mk = (id: string, created: string, amount: number, description: string, category: string, extra: Partial<Tx> = {}): Tx => ({
  id,
  created,
  amount,
  currency: 'GBP',
  description,
  merchant: extra.merchant ?? null,
  notes: '',
  is_load: false,
  settled: created,
  category,
  metadata: {},
  ...extra,
})

const current: Tx[] = []
// 240 small grocery spends on one day: forces the client to split windows (page limit is 100).
for (let i = 0; i < 240; i++) {
  current.push(mk(`tx_bulk_${i}`, new Date(Date.parse('2026-10-14T08:00:00Z') + i * 60_000).toISOString(), -(100 + i), 'TESCO STORES 3412 LONDON GBR', 'groceries', { merchant: 'merch_tesco' }))
}
current.push(
  mk('tx_salary_oct', '2026-10-28T07:00:00Z', 677067, 'ACME LTD SALARY', 'general', { is_load: false }),
  mk('tx_pot', '2026-10-29T10:00:00Z', -50000, 'pot_0000778xxfgh4iu8z83nWb', 'general'),
  mk('tx_pending', '2026-11-26T12:00:00Z', -1250, 'PRET A MANGER LONDON', 'eating_out', { settled: '' }),
  mk('tx_declined', '2026-11-20T12:00:00Z', -9999, 'SHOP DECLINED', 'shopping', { decline_reason: 'INSUFFICIENT_FUNDS' }),
  mk('tx_boundary', '2026-10-31T23:30:00Z', -4000, 'LATE NIGHT TAKEAWAY', 'eating_out'), // 31 Oct 23:30Z is 31 Oct in London (GMT from 25 Oct)
  mk('tx_bst', '2026-09-30T23:30:00Z', -700, 'BST MIDNIGHT COFFEE', 'eating_out'), // 1 Oct 00:30 in London (BST)
)
const joint: Tx[] = [
  mk('tx_j_1', '2026-10-01T10:00:00Z', -20000, 'COUNCIL TAX', 'bills'),
  mk('tx_j_2', '2026-10-03T10:00:00Z', 100000, 'TRANSFER IN', 'general', { is_load: true }),
]
const txs: Record<string, Tx[]> = { acc_mock_current: current, acc_mock_joint: joint }

createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  seen.push(`${req.method} ${url.pathname}`)
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  if (url.pathname === '/__requests') return send(200, seen)

  // The "authorisation page": approve straight away and return to the app with a code.
  if (url.pathname === '/' && req.method === 'GET') {
    const redirect = url.searchParams.get('redirect_uri')
    const state = url.searchParams.get('state')
    if (!redirect || !state) return send(400, { error: 'redirect_uri and state are required' })
    res.writeHead(302, { Location: `${redirect}${redirect.includes('?') ? '&' : '?'}code=mock-code&state=${encodeURIComponent(state)}` })
    return res.end()
  }

  if (url.pathname === '/oauth2/token' && req.method === 'POST') {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const f = new URLSearchParams(body)
      if (f.get('client_id') !== 'mock-client' || f.get('client_secret') !== 'mock-secret') return send(401, { error: 'invalid_client' })
      if (f.get('grant_type') === 'authorization_code' && f.get('code') === 'mock-code') return send(200, issue())
      if (f.get('grant_type') === 'refresh_token' && f.get('refresh_token') === refresh) return send(200, issue())
      return send(400, { error: 'invalid_grant' })
    })
    return
  }

  if (req.method !== 'GET') return send(405, { error: 'mock only serves GET here' })
  if (req.headers.authorization !== `Bearer ${access}` || !access) return send(401, { code: 'unauthorized.bad_access_token.evicted', message: 'invalid_token' })

  if (url.pathname === '/accounts') {
    const t = url.searchParams.get('account_type') as keyof typeof accounts | null
    // Unfiltered, the mock also returns an account type the app does not sync, to exercise the report.
    return send(200, { accounts: t ? (accounts[t] ?? []) : [...accounts.uk_retail, ...accounts.uk_retail_joint, { id: 'acc_mock_flex', description: 'Mock Flex', created: '2026-09-01T09:00:00Z' }] })
  }
  if (url.pathname === '/balance') {
    const b = balances[url.searchParams.get('account_id') ?? '']
    return b ? send(200, b) : send(404, { message: 'not found' })
  }
  if (url.pathname === '/transactions') {
    const all = txs[url.searchParams.get('account_id') ?? '']
    if (!all) return send(404, { message: 'not found' })
    const since = Date.parse(url.searchParams.get('since') ?? '1970-01-01T00:00:00Z')
    const before = Date.parse(url.searchParams.get('before') ?? '2100-01-01T00:00:00Z')
    const limit = Math.min(Number(url.searchParams.get('limit') ?? 30), 100)
    // Newest first, to prove the client does not depend on ordering.
    const page = all
      .filter((t) => Date.parse(t.created) >= since && Date.parse(t.created) < before)
      .sort((a, b) => Date.parse(b.created) - Date.parse(a.created))
      .slice(0, limit)
    return send(200, { transactions: page })
  }
  return send(404, { error: 'not found' })
}).listen(PORT, '0.0.0.0', () => console.log(`Mock Monzo on :${PORT}`))
