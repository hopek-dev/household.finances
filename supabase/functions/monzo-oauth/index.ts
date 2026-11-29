// Monzo OAuth for one household member.
//   POST (signed-in member)            -> { url }: the Monzo authorisation URL for this person
//   GET  ?code=...&state=... (Monzo)   -> exchanges the code, stores the tokens in Vault, redirects back to the app
// The client secret stays in this function's environment; tokens go straight to Vault and never to the browser.
// Function secrets: a client per Monzo login (see _shared/monzoProfiles.ts), MONZO_REDIRECT_URI (this function's public URL, exactly
// as registered with Monzo), APP_URL (where to send the person afterwards).
// Local mock only: MONZO_AUTH_BASE_OVERRIDE, MONZO_API_BASE_OVERRIDE.
import { adminClient, authenticate, cors, json } from '../_shared/auth.ts'
import { buildAuthUrl, exchangeCode, MonzoError } from '../_shared/monzo.ts'
import { clientFor, listProfiles, profileFor } from '../_shared/monzoProfiles.ts'

const need = (k: string): string => {
  const v = Deno.env.get(k)
  if (!v) throw new Error(`Function secret ${k} is not set`)
  return v
}

const toApp = (status: 'connected' | 'error', detail?: string) => {
  const url = new URL('/transactions', need('APP_URL'))
  url.searchParams.set('monzo', status)
  if (detail) url.searchParams.set('detail', detail)
  return new Response(null, { status: 302, headers: { Location: url.toString() } })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const admin = adminClient()
  if (!admin) return json({ error: 'Function is not configured' }, 500)

  // ---- start: a signed-in member asks for their own authorisation URL
  if (req.method === 'POST') {
    const caller = await authenticate(req, admin)
    if (caller instanceof Response) return caller
    if (caller.kind !== 'member') return json({ error: 'A signed-in member is required' }, 403)

    // `{ action: "profiles" }` lists the configured logins (names only); `{ profile }` starts connecting one of them.
    const body = (await req.json().catch(() => ({}))) as { action?: string; profile?: string }
    const env = Deno.env.toObject()
    const profiles = listProfiles(env)
    if (body.action === 'profiles') return json({ profiles })
    if (body.profile && !profiles.some((p) => p.id === body.profile)) return json({ error: 'Unknown Monzo profile' }, 400)
    const profile = body.profile ? profileFor(body.profile) : null
    const label = profile?.label ?? `Monzo - ${caller.displayName}`
    const client = clientFor(env, label)
    if (!client) return json({ error: 'No Monzo client is configured: add one to .env and run npm run connect' }, 400)

    const state = crypto.randomUUID() + crypto.randomUUID().replaceAll('-', '')
    const { error } = await admin.from('oauth_states').insert({
      state,
      household_id: caller.householdId,
      user_id: caller.userId,
      owner: profile?.owner ?? caller.displayName,
      label,
    })
    if (error) return json({ error: 'Could not start the connection' }, 500)
    const authBase = Deno.env.get('MONZO_AUTH_BASE_OVERRIDE')
    return json({
      url: buildAuthUrl({ clientId: client.clientId, redirectUri: need('MONZO_REDIRECT_URI'), state, ...(authBase ? { authBase } : {}) }),
    })
  }

  // ---- callback: Monzo sends the person's browser here
  if (req.method === 'GET') {
    const url = new URL(req.url)
    const code = url.searchParams.get('code')
    const state = url.searchParams.get('state')
    if (!code || !state) return toApp('error', 'missing_code')

    // The state is single-use and expires; it also tells us who started the flow.
    const { data: st } = await admin.from('oauth_states').select('*').eq('state', state).maybeSingle()
    if (st) await admin.from('oauth_states').delete().eq('state', state)
    if (!st || new Date(st.expires_at) < new Date()) return toApp('error', 'invalid_state')

    try {
      const apiBase = Deno.env.get('MONZO_API_BASE_OVERRIDE')
      const client = clientFor(Deno.env.toObject(), st.label)
      if (!client) throw new MonzoError('No client for this connection')
      const tokens = await exchangeCode({
        ...client,
        redirectUri: need('MONZO_REDIRECT_URI'),
        code,
        ...(apiBase ? { apiBase } : {}),
      })
      const { error } = await admin.rpc('upsert_monzo_connection', {
        p_household_id: st.household_id,
        p_label: st.label,
        p_owner: st.owner,
        p_monzo_user_id: tokens.userId,
        p_access: tokens.accessToken,
        p_refresh: tokens.refreshToken,
        p_expires_at: tokens.expiresAt.toISOString(),
      })
      if (error) throw new Error('store')
      await admin.from('audit_log').insert({
        household_id: st.household_id,
        user_id: st.user_id,
        action: 'SYNC',
        table_name: 'connections',
        new_data: { provider: 'monzo', event: 'connected', label: st.label, refresh_token: tokens.refreshToken !== null },
      })
      return toApp('connected')
    } catch (e) {
      return toApp('error', e instanceof MonzoError ? 'token_exchange_failed' : 'could_not_store')
    }
  }

  return json({ error: 'Method not allowed' }, 405)
})
