// A local stand-in for the Trading 212 API, for testing the sync without a real key.
// Serves only the two documented GET endpoints, checks HTTP Basic auth, and records every request so a
// test can prove nothing but GETs arrive. Not for production use.
//
//   node scripts/mock_t212.ts            (listens on :58999, expects key "mock-key" / secret "mock-secret")
//   point the function at it with T212_BASE_URL_OVERRIDE=http://host.docker.internal:58999/api/v0
import { createServer } from 'node:http'

const PORT = Number(process.env.MOCK_T212_PORT ?? 58999)
const expected = 'Basic ' + Buffer.from('mock-key:mock-secret').toString('base64')
const seen: string[] = []

const summary = {
  id: 98765432,
  currency: 'GBP',
  totalValue: 31401.72,
  cash: { availableToTrade: 1200.5, inPies: 0, reservedForOrders: 0 },
  investments: { currentValue: 30201.22, realizedProfitLoss: 120.4, totalCost: 25000, unrealizedProfitLoss: 5201.22 },
}
const positions = [
  {
    averagePricePaid: 150.25,
    createdAt: '2024-03-01T10:00:00Z',
    currentPrice: 190.5,
    instrument: { currency: 'USD', isin: 'US0378331005', name: 'Apple', ticker: 'AAPL_US_EQ' },
    quantity: 10.5,
    quantityAvailableForTrading: 10.5,
    quantityInPies: 0,
    walletImpact: { currency: 'GBP', currentValue: 1580.12, fxImpact: -3.2, totalCost: 1300, unrealizedProfitLoss: 280.12 },
  },
  {
    averagePricePaid: 410.1,
    createdAt: '2023-11-15T09:30:00Z',
    currentPrice: 455.9,
    instrument: { currency: 'GBP', isin: 'IE00B3XXRP09', name: 'Vanguard S&P 500 UCITS ETF', ticker: 'VUSAl_EQ' },
    quantity: 60,
    quantityAvailableForTrading: 60,
    quantityInPies: 0,
    walletImpact: { currency: 'GBP', currentValue: 28621.1, fxImpact: null, totalCost: 23700, unrealizedProfitLoss: 4921.1 },
  },
]

createServer((req, res) => {
  seen.push(`${req.method} ${req.url}`)
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (req.url === '/__requests') return send(200, seen)
  if (req.headers.authorization !== expected) return send(401, { error: 'Bad API key' })
  if (req.method !== 'GET') return send(405, { error: 'mock only serves GET' })
  if (req.url === '/api/v0/equity/account/summary') return send(200, summary)
  if (req.url === '/api/v0/equity/positions') return send(200, positions)
  return send(404, { error: 'not found' })
}).listen(PORT, '0.0.0.0', () => console.log(`Mock Trading 212 on :${PORT}`))
