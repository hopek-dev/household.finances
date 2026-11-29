import { money } from '@/lib/money'
import { isSpending } from './budgetActuals'
import { categorise, type RuleRow } from './categorise'

/** Where a rule can send a transaction: a budget category (by name) or out of the budget as a transfer. */
export const TRANSFER_TARGET = 'Transfer (excluded)'

/**
 * Common UK payees, as [text in the description, budget category]. Order matters: the first match wins, so the more
 * specific entry comes first (Uber Eats before Uber, supermarket petrol before the supermarket). Every text is long
 * or distinctive enough to be safe as a "contains" rule.
 */
export const STANDARD_RULES: [string, string][] = [
  // money moving between your own accounts, and paying off cards whose purchases are counted separately
  ['trading 212', 'Investments'], ['trading212', 'Investments'],
  ['pot_', TRANSFER_TARGET], ['american express', TRANSFER_TARGET], ['amex', TRANSFER_TARGET], ['barclaycard', TRANSFER_TARGET],
  // food: delivery and eating out before the apps and shops they share names with
  ['uber eats', 'Dining Out/Takeaway'], ['uber *eats', 'Dining Out/Takeaway'], ['ubereats', 'Dining Out/Takeaway'], ['deliveroo', 'Dining Out/Takeaway'],
  ['just eat', 'Dining Out/Takeaway'], ['mcdonald', 'Dining Out/Takeaway'], ['nando', 'Dining Out/Takeaway'], ['pret a manger', 'Dining Out/Takeaway'],
  ['starbucks', 'Dining Out/Takeaway'], ['costa coffee', 'Dining Out/Takeaway'], ['greggs', 'Dining Out/Takeaway'], ['five guys', 'Dining Out/Takeaway'],
  ['wagamama', 'Dining Out/Takeaway'],
  ['tesco petrol', 'Petrol'], ['tesco pfs', 'Petrol'], ['sainsburys petrol', 'Petrol'], ['asda petrol', 'Petrol'], ['shell', 'Petrol'], ['esso', 'Petrol'], ['texaco', 'Petrol'],
  ['tesco', 'Groceries'], ['sainsbury', 'Groceries'], ['asda', 'Groceries'], ['morrisons', 'Groceries'], ['aldi', 'Groceries'], ['lidl', 'Groceries'],
  ['waitrose', 'Groceries'], ['ocado', 'Groceries'], ['co-op', 'Groceries'], ['m&s simply food', 'Groceries'], ['iceland foods', 'Groceries'],
  // travel and transport
  ['uber', 'Uber/Taxi'], ['bolt.eu', 'Uber/Taxi'], ['free now', 'Uber/Taxi'], ['addison lee', 'Uber/Taxi'],
  ['tfl', 'Transport'], ['trainline', 'Transport'], ['national rail', 'Transport'], ['greater anglia', 'Transport'], ['southeastern', 'Transport'], ['thameslink', 'Transport'],
  ['ryanair', 'Travel & Holidays'], ['easyjet', 'Travel & Holidays'], ['british airways', 'Travel & Holidays'], ['booking.com', 'Travel & Holidays'], ['airbnb', 'Travel & Holidays'], ['expedia', 'Travel & Holidays'],
  // home and bills
  ['mortgage', 'Mortgage'], ['student loan', 'Student Loan Repayment'], ['council tax', 'Council Tax'],
  ['octopus energy', 'Electricity/Gas'], ['british gas', 'Electricity/Gas'], ['edf energy', 'Electricity/Gas'], ['ovo energy', 'Electricity/Gas'], ['e.on', 'Electricity/Gas'],
  ['thames water', 'Water'], ['affinity water', 'Water'], ['anglian water', 'Water'], ['southern water', 'Water'],
  ['virgin media', 'Internet'], ['community fibre', 'Internet'], ['hyperoptic', 'Internet'], ['broadband', 'Internet'],
  ['vodafone', 'Phone'], ['giffgaff', 'Phone'], ['o2 mobile', 'Phone'], ['ee limited', 'Phone'], ['three mobile', 'Phone'],
  ['tv licen', 'TV Licence'],
  ['screwfix', 'Home Repairs/Maintenance'], ['wickes', 'Home Repairs/Maintenance'], ['b&q', 'Home Repairs/Maintenance'], ['homebase', 'Home Repairs/Maintenance'],
  // car
  ['dvla', 'Car Road Tax'], ['kwik fit', 'Car Repairs / Maintenance'], ['halfords', 'Car Repairs / Maintenance'], ['admiral', 'Car Insurance'], ['hastings direct', 'Car Insurance'],
  // lifestyle
  ['netflix', 'Subscriptions'], ['spotify', 'Subscriptions'], ['disney plus', 'Subscriptions'], ['disneyplus', 'Subscriptions'], ['amazon prime', 'Subscriptions'], ['apple.com/bill', 'Subscriptions'], ['youtube', 'Subscriptions'],
  ['puregym', 'Personal Care (Includes Gym)'], ['david lloyd', 'Personal Care (Includes Gym)'], ['virgin active', 'Personal Care (Includes Gym)'], ['the gym', 'Personal Care (Includes Gym)'], ['boots', 'Personal Care (Includes Gym)'], ['superdrug', 'Personal Care (Includes Gym)'], ['barber', 'Personal Care (Includes Gym)'],
  ['amazon', 'Shopping'], ['amzn', 'Shopping'], ['argos', 'Shopping'], ['john lewis', 'Shopping'], ['ikea', 'Shopping'], ['uniqlo', 'Shopping'], ['zara', 'Shopping'],
  ['odeon', 'Entertainment'], ['cineworld', 'Entertainment'], ['vue cinema', 'Entertainment'], ['ticketmaster', 'Entertainment'], ['playstation', 'Entertainment'], ['steam games', 'Entertainment'],
  ['justgiving', 'Charity'], ['moonpig', 'Gifts'], ['nursery', 'Childcare'], ['overdraft', 'Bank/Credit Card Fees'], ['non-sterling', 'Bank/Credit Card Fees'],
]

/** Monzo's own categories that map cleanly onto a budget category. "bills", "general" and "cash" are too mixed. */
const MONZO_CATEGORY: Record<string, string> = {
  groceries: 'Groceries',
  eating_out: 'Dining Out/Takeaway',
  transport: 'Transport',
  entertainment: 'Entertainment',
  shopping: 'Shopping',
  personal_care: 'Personal Care (Includes Gym)',
  holidays: 'Travel & Holidays',
  charity: 'Charity',
  gifts: 'Gifts',
  family: 'Family Support',
  savings: TRANSFER_TARGET,
  transfers: TRANSFER_TARGET,
}

/** Short names turn up inside unrelated words ("tfl" in "netflix"), so they only match at the start of a description. */
export const matchTypeFor = (text: string): 'contains' | 'starts_with' => (text.length <= 5 ? 'starts_with' : 'contains')

/** Whether a standard payee is in a description: short names must be whole words. */
function mentions(description: string, text: string): boolean {
  if (matchTypeFor(text) === 'contains' || !/[a-z0-9]$/.test(text)) return description.includes(text)
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(description)
}

export interface HistoryTxn {
  date?: string
  account_id?: string
  monzo_notes?: string | null
  description: string | null
  merchant_name?: string | null
  merchant: string | null
  monzo_category: string | null
  amount: number
  category_id: string | null
  is_transfer: boolean
}

export interface RuleSuggestion {
  /** The text the rule will look for in the description. */
  match: string
  count: number
  /** Net of the matching transactions (negative = money out). */
  total: number
  example: string
  /** The uncategorised transactions behind the suggestion, newest first. */
  txns: HistoryTxn[]
  /** Category id, "transfer", or "" when nothing fits and the person has to choose. */
  target: string
  reason: 'your earlier choices' | 'known payee' | 'Monzo category' | 'no match'
}

/**
 * The stable part of a payee's description: lower case, cut at the first wide gap, reference number or date, so
 * "TESCO STORES 3297   LONDON" and "TESCO STORES 1120   LEEDS" give the same "tesco stores". It is always a piece
 * of the original, so a "contains" rule on it matches.
 */
export function payeeKey(description: string): string {
  const text = description.toLowerCase().trim()
  if (text.startsWith('pot_')) return 'pot_'
  const head = text.split(/\s{2,}/)[0]!
  const cut = head.search(/(\s+[#*]?\d|\d{4,}|\s+ref\b|\s+\d{1,2}[a-z]{3}\b)/)
  const key = (cut > 2 ? head.slice(0, cut) : head).replace(/[\s\-*,.:/]+$/, '')
  return key.length >= 3 ? key : head
}

/** One suggested rule per payee among the transactions that no approved rule or choice covers yet. */
export function suggestRules(txns: HistoryTxn[], categories: { id: string; name: string; kind: 'income' | 'expense'; group?: string | null }[], rules: RuleRow[]): RuleSuggestion[] {
  const idByName = new Map(categories.map((c) => [c.name, c.id]))
  const targetOf = (name: string | undefined) => (name === undefined ? '' : name === TRANSFER_TARGET ? 'transfer' : (idByName.get(name) ?? ''))
  // Money coming back from savings or a purchase is netted there, so it may be filed under those.
  const spending = new Set(categories.filter(isSpending).map((c) => c.id))

  const learned = new Map<string, Map<string, number>>()
  const open = new Map<string, HistoryTxn[]>()
  for (const t of txns) {
    // The shop's name is clearer than the bank's description, and rules match either.
    const key = payeeKey(t.merchant_name ?? t.description ?? '')
    if (key.length < 3) continue
    const chosen = t.is_transfer ? 'transfer' : t.category_id
    if (chosen) {
      const votes = learned.get(key) ?? new Map<string, number>()
      votes.set(chosen, (votes.get(chosen) ?? 0) + 1)
      learned.set(key, votes)
    } else {
      const found = categorise(t, rules)
      if (!found.category_id && !found.is_transfer) open.set(key, [...(open.get(key) ?? []), t])
    }
  }

  return [...open]
    .map(([match, group]): RuleSuggestion => {
      const total = group.reduce((a, t) => a.plus(t.amount), money(0))
      const incoming = total.gt(0)
      const votes = [...(learned.get(match) ?? [])].sort((a, b) => b[1] - a[1])[0]
      const known = STANDARD_RULES.find(([text]) => mentions(match, text))
      const monzo = group.map((t) => MONZO_CATEGORY[t.monzo_category ?? '']).find(Boolean)
      let target = votes?.[0] ?? ''
      let reason: RuleSuggestion['reason'] = votes ? 'your earlier choices' : 'no match'
      if (!target && targetOf(known?.[1])) [target, reason] = [targetOf(known![1]), 'known payee']
      // Money coming in is not guessed from a spending category (it may be a refund, a repayment or pay).
      if (!target && !incoming && targetOf(monzo)) [target, reason] = [targetOf(monzo), 'Monzo category']
      if (!target && incoming) {
        const income = /salary|payroll/.test(match) ? '' : /interest|dividend/.test(match) ? targetOf('Interest & Dividends') : ''
        if (income) [target, reason] = [income, 'known payee']
      }
      // A pay-in must not be filed as spending unless the person has done so before.
      if (incoming && reason === 'known payee' && target !== 'transfer' && spending.has(target)) [target, reason] = ['', 'no match']
      return { match, count: group.length, total: total.toNumber(), example: group[0]!.description ?? '', txns: [...group].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')), target, reason }
    })
    .sort((a, b) => b.count - a.count || a.match.localeCompare(b.match))
}

/** The standard payee rules not already present, ready to insert (they run after your own rules). */
export function standardRuleRows(categories: { id: string; name: string }[], existing: Pick<RuleRow, 'match_value'>[]) {
  const idByName = new Map(categories.map((c) => [c.name, c.id]))
  const have = new Set(existing.map((r) => r.match_value.trim().toLowerCase()))
  return STANDARD_RULES.flatMap(([text, name], i) => {
    const transfer = name === TRANSFER_TARGET
    const category_id = transfer ? null : (idByName.get(name) ?? null)
    if (have.has(text) || (!transfer && !category_id)) return []
    // The list order is the match order, so it is kept in the priority.
    return [{ match_field: 'description' as const, match_type: matchTypeFor(text), match_value: text, category_id, is_transfer: transfer, priority: 200 + i, is_suggestion: false }]
  })
}
