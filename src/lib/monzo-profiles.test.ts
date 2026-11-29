import { describe, expect, it } from 'vitest'
import { clientFor, listProfiles } from '../../supabase/functions/_shared/monzoProfiles'

const env = {
  MONZO_CLIENT_ID: 'shared',
  MONZO_CLIENT_SECRET: 's0',
  MONZO_HOPE_CLIENT_ID: 'h',
  MONZO_HOPE_CLIENT_SECRET: 's1',
  MONZO_HOPE_BUSINESS_CLIENT_ID: 'hb',
  MONZO_HOPE_BUSINESS_CLIENT_SECRET: 's2',
  MONZO_VANESSA_CLIENT_ID: 'v',
  MONZO_REDIRECT_URI: 'x',
}

describe('Monzo profiles', () => {
  it('lists the named clients that are complete, with a label and owner', () => {
    expect(listProfiles(env)).toEqual([
      { id: 'HOPE', label: 'Monzo - Hope', owner: 'Hope' },
      { id: 'HOPE_BUSINESS', label: 'Monzo - Hope Business', owner: 'Hope' },
    ])
  })
  it('finds a connection’s client by its label, falling back to the unnamed one', () => {
    expect(clientFor(env, 'Monzo - Hope Business')?.clientId).toBe('hb')
    expect(clientFor(env, 'Monzo - Hope')?.clientId).toBe('h')
    expect(clientFor(env, 'Monzo - Vanessa')?.clientId).toBe('shared')
    expect(clientFor({}, 'Monzo - Hope')).toBeNull()
  })
})
