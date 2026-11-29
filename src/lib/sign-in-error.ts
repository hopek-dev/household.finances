/** Turns a Supabase Auth sign-in error into a message that says what to do. */
export function describeSignInError(error: { code?: string | undefined; status?: number | undefined; message?: string | undefined }): string {
  // The database gate (allowed_emails) rejects unknown addresses with this message.
  if (error.code === 'P0001' || error.message?.includes('email_not_allowed')) {
    return 'That email is not on the allowed list. Add it to the allowed_emails table in your Supabase project, then try again.'
  }
  switch (error.code) {
    case 'invalid_credentials':
      return 'Wrong email or password. If you have not set a password yet, use the emailed link, then set one in Settings.'
    case 'email_not_confirmed':
      return 'That email has not been confirmed. Use the emailed link once, then sign in with your password.'
    case 'otp_disabled':
    case 'signup_disabled':
      return 'Sign-ups are switched off on this Supabase project, so new people cannot sign in. Turn on "Allow new users to sign up" in Auth settings; the allowed_emails table keeps everyone else out.'
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many sign-in emails were requested. Wait a minute and try again, or use the link already in your inbox.'
    case 'email_address_invalid':
      return 'Enter a valid email address.'
    case 'unexpected_failure':
    case 'hook_timeout':
      return 'The sign-in service had a problem sending the email. Try again shortly.'
  }
  if (error.status === 429) return 'Too many sign-in emails were requested. Wait a minute and try again.'
  if (error.status === undefined || error.status === 0) return 'Could not reach the server. Check your connection and the Supabase URL in .env.local.'
  return `Could not sign in (${error.code ?? error.status}).`
}

export const PASSWORD_MIN = 12

/** The same for changing a password. */
export function describePasswordError(error: { code?: string | undefined; status?: number | undefined }): string {
  switch (error.code) {
    case 'weak_password':
      return 'That password is too weak. Use a longer one that is hard to guess.'
    case 'same_password':
      return 'That is already your password.'
    case 'reauthentication_needed':
      return 'For safety, sign out, sign in again with the emailed link, then set the password straight away.'
  }
  return `Could not save the password (${error.code ?? error.status ?? 'no connection'}).`
}

