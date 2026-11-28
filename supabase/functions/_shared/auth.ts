import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

export function adminClient(): SupabaseClient | null {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) return null
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

export type Caller =
  | { kind: 'scheduler' }
  | { kind: 'member'; userId: string; householdId: string; displayName: 'Hope' | 'Vanessa' }

/**
 * verify_jwt is off for these functions (publishable keys are not JWTs), so every caller is checked here:
 * either the scheduler, presenting CRON_SECRET, or a signed-in household member presenting their access token.
 */
export async function authenticate(req: Request, admin: SupabaseClient): Promise<Caller | Response> {
  const presented = req.headers.get('x-cron-secret')
  if (presented) {
    const secret = Deno.env.get('CRON_SECRET')
    if (!secret || !safeEqual(presented, secret)) return json({ error: 'Unauthorized' }, 401)
    return { kind: 'scheduler' }
  }
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '')
  if (!token) return json({ error: 'Unauthorized' }, 401)
  const { data: user, error } = await admin.auth.getUser(token)
  if (error || !user.user) return json({ error: 'Unauthorized' }, 401)
  const { data: member } = await admin.from('household_members').select('household_id, display_name').eq('user_id', user.user.id).maybeSingle()
  if (!member) return json({ error: 'Not a household member' }, 403)
  return { kind: 'member', userId: user.user.id, householdId: member.household_id, displayName: member.display_name }
}

/** The latest GBP-per-unit rate for a currency (1 for GBP); throws when none is stored. */
export async function rateToGbp(admin: SupabaseClient, householdId: string, currency: string): Promise<number> {
  if (currency === 'GBP') return 1
  const { data } = await admin
    .from('fx_rates')
    .select('rate_to_gbp')
    .eq('household_id', householdId)
    .eq('currency', currency)
    .order('as_of', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (!data) throw new Error(`No FX rate for ${currency}`)
  return Number(data.rate_to_gbp)
}
