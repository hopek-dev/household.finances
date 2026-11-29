import { categorise, type RuleRow } from './categorise'
import { payeeKey, type HistoryTxn } from './suggestRules'

/** How much earlier choices for one payee must agree before they are copied. */
const AGREEMENT = 0.8

export interface AutoGroup {
  /** The payee the transactions share. */
  payee: string
  /** Where they would go: a category, or out of the budget as a transfer. */
  category_id: string | null
  is_transfer: boolean
  ids: string[]
  example: string
  /** Net of the transactions (negative = money out). */
  total: number
  /** Why: a saved rule, or how many earlier transactions for this payee went the same way. */
  reason: string
}

type Txn = HistoryTxn & { id: string }
type Choice = { category_id: string | null; is_transfer: boolean }

const shopOf = (t: HistoryTxn) => (t.merchant_name ? payeeKey(t.merchant_name) : '')
const lineOf = (t: HistoryTxn) => (t.description ? payeeKey(t.description) : '')
/** Money in and money out are learnt apart: a refund or repayment is not assumed to be like a purchase. */
const side = (t: HistoryTxn) => (t.amount > 0 ? 'in' : 'out')

/**
 * Works out where each uncategorised transaction should go from what has been done before: a saved rule first, then
 * how the same payee was categorised earlier. Transactions with neither, or with mixed history, are left alone.
 */
export function autoCategorise(txns: Txn[], rules: RuleRow[]): { groups: AutoGroup[]; left: number } {
  const votes = new Map<string, Map<string, number>>()
  const choices = new Map<string, Choice>()
  const shops = new Set<string>()
  for (const t of txns) {
    if (!t.category_id && !t.is_transfer) continue
    const choice: Choice = { category_id: t.is_transfer ? null : t.category_id, is_transfer: t.is_transfer }
    const to = choice.is_transfer ? 'transfer' : choice.category_id!
    choices.set(to, choice)
    if (shopOf(t).length >= 3) shops.add(shopOf(t))
    // Learnt under the shop's name and under the bank's wording, as not every source gives both.
    for (const key of new Set([shopOf(t), lineOf(t)])) {
      if (key.length < 3) continue
      const mine = votes.get(`${side(t)}|${key}`) ?? new Map<string, number>()
      mine.set(to, (mine.get(to) ?? 0) + 1)
      votes.set(`${side(t)}|${key}`, mine)
    }
  }
  // Longest first, so "uber eats" is tried before "uber".
  const knownShops = [...shops].filter((s) => s.length >= 4).sort((a, b) => b.length - a.length)

  const fromHistory = (t: Txn): { choice: Choice; payee: string; reason: string } | null => {
    // A statement line has no shop name: it may begin with one that other sources gave.
    const line = lineOf(t)
    const started = t.merchant_name ? undefined : knownShops.find((s) => line === s || line.startsWith(`${s} `))
    for (const key of [shopOf(t), line, started ?? '']) {
      const mine = key.length >= 3 ? votes.get(`${side(t)}|${key}`) : undefined
      if (!mine) continue
      const total = [...mine.values()].reduce((a, n) => a + n, 0)
      const [to, count] = [...mine].sort((a, b) => b[1] - a[1])[0]!
      // The closest match decides: mixed history there is not overruled by a looser one.
      if (count / total < AGREEMENT) return null
      return { choice: choices.get(to)!, payee: key, reason: `${count} of ${total} earlier` }
    }
    return null
  }

  const groups = new Map<string, AutoGroup>()
  let left = 0
  for (const t of txns) {
    if (t.category_id || t.is_transfer) continue
    const rule = categorise(t, rules)
    const found =
      rule.category_id || rule.is_transfer
        ? { choice: { category_id: rule.category_id, is_transfer: rule.is_transfer }, payee: shopOf(t) || lineOf(t), reason: 'saved rule' }
        : fromHistory(t)
    if (!found) {
      left++
      continue
    }
    const key = `${found.payee}|${found.choice.category_id}|${found.choice.is_transfer}|${found.reason === 'saved rule'}`
    const group = groups.get(key) ?? { payee: found.payee, ...found.choice, ids: [], example: t.description ?? t.merchant_name ?? '', total: 0, reason: found.reason }
    group.ids.push(t.id)
    group.total = Math.round((group.total + t.amount) * 100) / 100
    groups.set(key, group)
  }
  return { groups: [...groups.values()].sort((a, b) => b.ids.length - a.ids.length || a.payee.localeCompare(b.payee)), left }
}
