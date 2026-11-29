// Category rules, used by the app (re-exported from src/lib/finance/categorise.ts) and by Edge Functions.
// No Deno, Node or app imports. monzo-sync still carries its own copy.

export interface RuleRow {
  id: string
  match_field: 'merchant' | 'description' | 'monzo_category'
  match_type: 'equals' | 'contains' | 'starts_with'
  match_value: string
  category_id: string | null
  /** A matching rule can instead mark the transaction as a transfer (excluded from the budget). */
  is_transfer: boolean
  /** Lower runs first; ties keep list order. */
  priority: number
  is_suggestion: boolean
}

export interface CategorisableTxn {
  description: string | null
  merchant: string | null
  /** The shop's name, when Monzo has given it. */
  merchant_name?: string | null
  monzo_category: string | null
}

export interface Categorisation {
  category_id: string | null
  is_transfer: boolean
  rule_id: string | null
}

const norm = (v: string | null | undefined) => (v ?? '').trim().toLowerCase()

export function ruleMatches(rule: RuleRow, txn: CategorisableTxn): boolean {
  const target = norm(rule.match_value)
  if (target === '') return false
  // A rule on the description or merchant also matches the merchant's name.
  const values = [norm(txn[rule.match_field]), rule.match_field === 'monzo_category' ? '' : norm(txn.merchant_name)].filter(Boolean)
  return values.some((value) => (rule.match_type === 'equals' ? value === target : rule.match_type === 'contains' ? value.includes(target) : value.startsWith(target)))
}

/**
 * First matching rule wins (lowest priority number first). Suggestions, which await approval, never apply.
 * No match leaves the transaction uncategorised.
 */
export function categorise(txn: CategorisableTxn, rules: RuleRow[]): Categorisation {
  const ordered = rules
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => !r.is_suggestion)
    .sort((a, b) => a.r.priority - b.r.priority || a.i - b.i)
  for (const { r } of ordered) {
    if (ruleMatches(r, txn)) return { category_id: r.is_transfer ? null : r.category_id, is_transfer: r.is_transfer, rule_id: r.id }
  }
  return { category_id: null, is_transfer: false, rule_id: null }
}
