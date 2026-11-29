/**
 * What each holding is actually invested in, so exposure can be tracked across accounts: a pension is not an asset
 * class, the fund inside it is. A mix is percentages that are scaled to 100 when used.
 */
export const CLASSES = ['Equities', 'Real estate', 'Bonds', 'Cash', 'Not classified'] as const
export type AssetKind = (typeof CLASSES)[number]

export interface Mix {
  /** The fund or what the holding is. */
  fund: string
  weights: Partial<Record<AssetKind, number>>
  /** Where the weights come from, shown beside them. */
  source: string
  /** True for the app's starting guess; false once the person has typed their own. */
  assumed: boolean
}

/** Published mixes for the pension funds the household named, matched on the account's name. */
const FUNDS: { match: RegExp; mix: Mix }[] = [
  {
    match: /\bICG\b/i,
    mix: {
      fund: 'HL Growth Fund',
      weights: { Equities: 83.5, Bonds: 15.1, Cash: 1.5 },
      source: 'Hargreaves Lansdown fund guide, asset split at 31 Oct 2025 ("Cash & Other" shown as cash). No property line.',
      assumed: false,
    },
  },
  {
    match: /\b(BofA|WTW|Bank of America)\b/i,
    mix: {
      fund: 'Equity Lifestyle Fund (taken as LifeSight Equity Fund)',
      weights: { Equities: 100 },
      source:
        'LifeSight Climate Disclosure to 5 Apr 2026: about 97% listed global equities and up to 10% private equity; no property. The exact fund name was not found in public documents: check your statement.',
      assumed: true,
    },
  },
]

/** The starting mix for an account that has none of its own. */
export function defaultMix(account: { name: string; type: string }): Mix {
  const named = account.type === 'pension' ? FUNDS.find((f) => f.match.test(account.name)) : undefined
  if (named) return named.mix
  switch (account.type) {
    case 'stocks_shares':
      return { fund: 'Shares', weights: { Equities: 100 }, source: 'Assumed: shares and share funds counted as equities.', assumed: true }
    case 'property':
    case 'other_property':
      return { fund: 'Property or land', weights: { 'Real estate': 100 }, source: 'Property and land.', assumed: false }
    case 'cash':
      return { fund: 'Cash', weights: { Cash: 100 }, source: 'Cash account.', assumed: false }
    default:
      return { fund: 'Fund not set', weights: { 'Not classified': 100 }, source: 'Set the mix from the fund factsheet.', assumed: true }
  }
}

/** The `holdings_mix` assumption (JSON by account id); bad entries are ignored. */
export function parseMixes(text: unknown): Record<string, Mix> {
  try {
    const v = JSON.parse(typeof text === 'string' && text !== '' ? text : '{}') as Record<string, Partial<Mix>>
    return Object.fromEntries(
      Object.entries(v).flatMap(([id, m]) => {
        const weights = Object.fromEntries(Object.entries(m?.weights ?? {}).filter(([k, n]) => (CLASSES as readonly string[]).includes(k) && typeof n === 'number' && n > 0))
        return Object.keys(weights).length === 0 ? [] : [[id, { fund: String(m.fund ?? ''), weights, source: 'Typed by you.', assumed: false } satisfies Mix]]
      }),
    )
  } catch {
    return {}
  }
}

export const mixTotal = (weights: Mix['weights']) => Object.values(weights).reduce((a, n) => a + (n ?? 0), 0)

/** Pounds by asset class across holdings, in the fixed class order. */
export function lookThrough(holdings: { gbp: number; mix: Mix }[]): { name: AssetKind; value: number }[] {
  return CLASSES.map((name) => ({
    name,
    value:
      Math.round(
        holdings.reduce((sum, h) => {
          const total = mixTotal(h.mix.weights)
          return total === 0 ? sum : sum + (h.gbp * (h.mix.weights[name] ?? 0)) / total
        }, 0) * 100,
      ) / 100,
  }))
}
