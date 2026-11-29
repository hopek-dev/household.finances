// Several Monzo logins, each with its own developer client. A "profile" is one client:
//   MONZO_<NAME>_CLIENT_ID / MONZO_<NAME>_CLIENT_SECRET   e.g. HOPE, VANESSA, HOPE_BUSINESS
//   MONZO_CLIENT_ID / MONZO_CLIENT_SECRET                  the unnamed client, shared by anyone without their own
// A profile's connection is labelled "Monzo - <Name>", which is how its client is found again when refreshing tokens.
// No imports: used by the Edge Functions (Deno) and unit-tested from the app.

type Env = Record<string, string | undefined>

export interface MonzoProfile {
  /** e.g. "HOPE_BUSINESS" */
  id: string
  /** e.g. "Monzo - Hope Business" */
  label: string
  /** Set when the name starts with a person (or Joint); otherwise whoever connects it owns it. */
  owner: 'Hope' | 'Vanessa' | 'Joint' | null
}

const title = (word: string) => word.charAt(0) + word.slice(1).toLowerCase()

export function profileFor(id: string): MonzoProfile {
  const words = id.split('_').filter(Boolean)
  const first = title(words[0] ?? '')
  return { id, label: `Monzo - ${words.map(title).join(' ')}`, owner: first === 'Hope' || first === 'Vanessa' || first === 'Joint' ? first : null }
}

/** The profiles that have both an ID and a secret. */
export function listProfiles(env: Env): MonzoProfile[] {
  return Object.keys(env)
    .map((k) => /^MONZO_([A-Z0-9_]+)_CLIENT_ID$/.exec(k)?.[1])
    .filter((id): id is string => Boolean(id && env[`MONZO_${id}_CLIENT_ID`] && env[`MONZO_${id}_CLIENT_SECRET`]))
    .sort()
    .map(profileFor)
}

/** The client for a connection label: the profile of that name, else the unnamed client, else nothing. */
export function clientFor(env: Env, label: string): { clientId: string; clientSecret: string } | null {
  const id = label.replace(/^Monzo - /, '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')
  for (const prefix of [`MONZO_${id}_`, 'MONZO_']) {
    const clientId = env[`${prefix}CLIENT_ID`]
    const clientSecret = env[`${prefix}CLIENT_SECRET`]
    if (clientId && clientSecret) return { clientId, clientSecret }
  }
  return null
}

/**
 * Monzo describes accounts by internal user ids ("user_0000…", "Joint account between user_… and user_…"). A name
 * containing one is replaced by who it belongs to; any other name (including one the household typed) is kept.
 */
export function friendlyMonzoName(name: string, owner: string): string {
  if (!/user_[0-9A-Za-z]{6,}/.test(name)) return name
  return owner === 'Joint' || /joint account/i.test(name) ? 'Monzo - Joint account' : `Monzo - ${owner} current account`
}

/** Friendly names for a list of accounts, numbered where two would otherwise be the same. */
export function withFriendlyNames<T extends { name: string; owner: string }>(accounts: T[]): T[] {
  const taken = new Set(accounts.map((a) => a.name))
  return accounts.map((a) => {
    const friendly = friendlyMonzoName(a.name, a.owner)
    if (friendly === a.name) return a
    let name = friendly
    for (let n = 2; taken.has(name); n++) name = `${friendly} ${n}`
    taken.add(name)
    return { ...a, name }
  })
}
