import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase/client'
import { describeSignInError } from '@/lib/sign-in-error'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'

const schema = z.object({ email: z.string().email('Enter a valid email address'), password: z.string() })
type Form = z.infer<typeof schema>

/**
 * Email and password, so a phone's home screen app can sign in without leaving it. The emailed link stays for the
 * first visit and for a forgotten password: sign in with it, then set a password in Settings.
 */
export function Login() {
  const [sent, setSent] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { email: '', password: '' } })

  async function signIn({ email, password }: Form) {
    if (password === '') {
      setError('password', { message: 'Enter your password, or use the emailed link below' })
      return
    }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setErrorMessage(error ? describeSignInError(error) : '')
  }

  async function sendLink({ email }: Form) {
    // Sign-ups are on, but a database trigger refuses any email that is not in allowed_emails, so only the
    // household members can ever get an account (or an email).
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
    })
    setErrorMessage(error ? describeSignInError(error) : '')
    setSent(!error)
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-linear-to-br from-slate-900 via-slate-800 to-blue-900 px-4">
      <Card className="w-full max-w-sm space-y-5 p-6 shadow-2xl sm:p-8">
        <span aria-hidden className="grid size-11 place-items-center rounded-2xl bg-blue-600 font-semibold text-white">
          HF
        </span>
        <h1>Household Finances</h1>
        {sent ? (
          <p role="status">Check your inbox for a sign-in link. Open it, then set a password under Settings &gt; Sign-in access.</p>
        ) : (
          <form onSubmit={handleSubmit(signIn)} className="space-y-3" noValidate>
            <label htmlFor="email" className="block text-sm font-medium">
              Email
            </label>
            <Input id="email" type="email" autoComplete="username" {...register('email')} />
            {errors.email && <p className="text-sm text-red-600">{errors.email.message}</p>}
            <label htmlFor="password" className="block text-sm font-medium">
              Password
            </label>
            <Input id="password" type="password" autoComplete="current-password" {...register('password')} />
            {errors.password && <p className="text-sm text-red-600">{errors.password.message}</p>}
            {errorMessage && (
              <p role="alert" className="text-sm text-red-600">
                {errorMessage}
              </p>
            )}
            <Button type="submit" disabled={isSubmitting} className="w-full">
              Sign in
            </Button>
            <Button type="button" variant="ghost" disabled={isSubmitting} className="w-full" onClick={() => void handleSubmit(sendLink)()}>
              Email me a sign-in link instead
            </Button>
          </form>
        )}
      </Card>
    </main>
  )
}
