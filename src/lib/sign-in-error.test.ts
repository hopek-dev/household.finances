import { describe, expect, it } from 'vitest'
import { describeSignInError } from './sign-in-error'

describe('describeSignInError', () => {
  it('explains an unknown user (signups are disabled)', () => {
    expect(describeSignInError({ code: 'otp_disabled', status: 422 })).toMatch(/not one of the two household accounts/)
  })
  it('explains rate limits', () => {
    expect(describeSignInError({ code: 'over_email_send_rate_limit', status: 429 })).toMatch(/Wait a minute/)
    expect(describeSignInError({ status: 429 })).toMatch(/Wait a minute/)
  })
  it('explains a network failure', () => {
    expect(describeSignInError({ status: 0 })).toMatch(/Could not reach the server/)
    expect(describeSignInError({})).toMatch(/Could not reach the server/)
  })
  it('falls back to the code, never the raw message', () => {
    const msg = describeSignInError({ code: 'weird', status: 500, message: 'secret internals' })
    expect(msg).toContain('weird')
    expect(msg).not.toContain('secret internals')
  })
})
