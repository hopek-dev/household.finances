import { describe, expect, it } from 'vitest'
import { describePasswordError, describeSignInError } from './sign-in-error'

describe('describeSignInError', () => {
  it('explains an email that is not on the allow-list', () => {
    expect(describeSignInError({ code: 'P0001', status: 500, message: 'email_not_allowed' })).toMatch(/not on the allowed list/)
    expect(describeSignInError({ status: 500, message: 'Database error: email_not_allowed' })).toMatch(/not on the allowed list/)
  })
  it('explains when sign-ups are switched off on the project', () => {
    expect(describeSignInError({ code: 'otp_disabled', status: 422 })).toMatch(/Allow new users to sign up/)
    expect(describeSignInError({ code: 'signup_disabled', status: 422 })).toMatch(/Allow new users to sign up/)
  })
  it('explains rate limits', () => {
    expect(describeSignInError({ code: 'over_email_send_rate_limit', status: 429 })).toMatch(/Wait a minute/)
    expect(describeSignInError({ status: 429 })).toMatch(/Wait a minute/)
  })
  it('explains a wrong password, including before one is set', () => {
    expect(describeSignInError({ code: 'invalid_credentials', status: 400 })).toMatch(/Wrong email or password.*emailed link/)
  })
  it('explains why a password could not be saved', () => {
    expect(describePasswordError({ code: 'weak_password' })).toMatch(/too weak/)
    expect(describePasswordError({ code: 'reauthentication_needed' })).toMatch(/sign in again/)
    expect(describePasswordError({ status: 500 })).toContain('500')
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
