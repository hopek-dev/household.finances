import { describe, expect, it } from 'vitest'
import { clientFor, friendlyMonzoName, listProfiles, withFriendlyNames } from '../../supabase/functions/_shared/monzoProfiles'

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

describe('Monzo account names', () => {
  it('replaces internal user ids with who the account belongs to, and keeps other names', () => {
    expect(friendlyMonzoName('Monzo - user_00009omy2HQDeSr6smZYx9', 'Hope')).toBe('Monzo - Hope current account')
    expect(friendlyMonzoName('Monzo - Joint account between user_0000AriJoy34bY and user_00009omy2HQDeS', 'Joint')).toBe('Monzo - Joint account')
    expect(friendlyMonzoName('Everyday spending', 'Hope')).toBe('Everyday spending')
  })
  it('numbers accounts that would otherwise share a name', () => {
    const rows = [
      { name: 'Monzo - user_00009aaaaaa', owner: 'Hope' },
      { name: 'Monzo - user_00009bbbbbb', owner: 'Hope' },
    ]
    expect(withFriendlyNames(rows).map((r) => r.name)).toEqual(['Monzo - Hope current account', 'Monzo - Hope current account 2'])
  })
})
