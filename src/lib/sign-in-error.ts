/** Turns a Supabase Auth error from signInWithOtp into a message that says what to do. */
export function describeSignInError(error: { code?: string | undefined; status?: number | undefined; message?: string | undefined }): string {
  switch (error.code) {
    case 'otp_disabled':
    case 'signup_disabled':
      return 'That email is not one of the two household accounts. If it should be, create the users with scripts/bootstrap.ts on this project.'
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
  return `Could not send a sign-in link (${error.code ?? error.status}).`
}
