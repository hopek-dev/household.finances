import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase/client'
import { describeSignInError } from '@/lib/sign-in-error'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card } from '@/components/ui/card'

const schema = z.object({ email: z.string().email('Enter a valid email address') })
type Form = z.infer<typeof schema>

export function Login() {
  const [status, setStatus] = useState<'idle' | 'sent' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Form>({ resolver: zodResolver(schema) })

  async function onSubmit({ email }: Form) {
    // Sign-ups are on, but a database trigger refuses any email that is not in allowed_emails, so only the
    // household members can ever get an account (or an email).
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: window.location.origin },
    })
    setErrorMessage(error ? describeSignInError(error) : '')
    setStatus(error ? 'error' : 'sent')
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-sm items-center px-4">
      <Card className="w-full space-y-4">
        <h1 className="text-xl font-semibold">Household Finances</h1>
        {status === 'sent' ? (
          <p role="status">Check your inbox for a sign-in link.</p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-3" noValidate>
            <label htmlFor="email" className="block text-sm font-medium">
              Email
            </label>
            <Input id="email" type="email" autoComplete="email" {...register('email')} />
            {errors.email && <p className="text-sm text-red-600">{errors.email.message}</p>}
            {status === 'error' && (
              <p role="alert" className="text-sm text-red-600">
                {errorMessage}
              </p>
            )}
            <Button type="submit" disabled={isSubmitting} className="w-full">
              Send magic link
            </Button>
          </form>
        )}
      </Card>
    </main>
  )
}
