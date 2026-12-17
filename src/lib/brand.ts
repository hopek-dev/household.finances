/** The colours of an account's card: its provider's where it is recognised, otherwise its kind of account's. */
export interface Brand {
  /** CSS gradient. */
  background: string
  /** Text on it: dark on light cards only. */
  dark: boolean
  /** A two-letter mark for the round badge. */
  mark: string
}

const gradient = (from: string, to: string) => `linear-gradient(135deg, ${from} 0%, ${to} 100%)`

const TYPES: Record<string, string> = {
  cash: gradient('#0fb59d', '#066e60'),
  stocks_shares: gradient('#4f7cff', '#2438b8'),
  pension: gradient('#8b6cff', '#4a2fb5'),
  property: gradient('#d1893f', '#8a4f1c'),
  other_property: gradient('#c47a52', '#7d4326'),
  liability: gradient('#c4506a', '#6f2234'),
}

/** First match wins, so the specific card names come before the general provider. */
const PROVIDERS: [RegExp, { background: string; dark?: boolean }][] = [
  [/monzo/i, { background: gradient('#ff6a5c', '#d93a2b') }],
  [/wise/i, { background: gradient('#b4ef7e', '#86d44b'), dark: true }],
  [/british airways/i, { background: gradient('#2b86e6', '#0b4a9e') }],
  [/preferred|gold|platinum/i, { background: gradient('#b79f55', '#7b6628') }],
  [/american express|amex/i, { background: gradient('#4a7fa5', '#27495f') }],
  [/trading ?212/i, { background: gradient('#1fbbb6', '#0a7f7b') }],
  [/nationwide|mortgage/i, { background: gradient('#d1584d', '#82241d') }],
  [/uas|student loan/i, { background: gradient('#7a5cc9', '#412a85') }],
]

export function brandFor(account: { name: string; type: string; provider?: string | null | undefined }): Brand {
  const text = `${account.name} ${account.provider ?? ''}`
  const hit = PROVIDERS.find(([pattern]) => pattern.test(text))?.[1]
  const words = account.name.replace(/^(pension|stocks & shares|cash)\s*-\s*/i, '').split(/[^A-Za-z0-9]+/).filter(Boolean)
  const mark = ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? words[0]?.[1] ?? '')).toUpperCase()
  return { background: hit?.background ?? TYPES[account.type] ?? TYPES.cash!, dark: hit?.dark ?? false, mark }
}

/** The colours of a whole kind of account, for a group's card. */
export const typeBackground = (type: string): string => TYPES[type] ?? TYPES.cash!
