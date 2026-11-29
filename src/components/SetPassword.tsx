import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/lib/auth'
import { describePasswordError, PASSWORD_MIN } from '@/lib/sign-in-error'
import { supabase } from '@/lib/supabase/client'

/** Sets or changes the signed-in person's own password. */
export function SetPassword() {
  const { session } = useAuth()
  const [password, setPassword] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const short = password !== '' && password.length < PASSWORD_MIN
  const differ = again !== '' && again !== password
  const ready = password.length >= PASSWORD_MIN && again === password

  const save = async () => {
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    setMessage(error ? { ok: false, text: describePasswordError(error) } : { ok: true, text: 'Password saved. Use it with your email to sign in on any device.' })
    if (!error) {
      setPassword('')
      setAgain('')
    }
  }

  return (
    <Card>
      <h2 className="font-semibold">Your password</h2>
      <p className="mb-3 text-sm text-slate-600">
        For signing in without an email, including from a phone’s home screen. Use at least {PASSWORD_MIN} characters that you use nowhere else; let your phone or password manager make one.
      </p>
      <form
        className="flex max-w-sm flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (ready) void save()
        }}
      >
        {/* Lets a password manager file the password under the right account. */}
        <input type="email" autoComplete="username" value={session?.user.email ?? ''} readOnly hidden />
        <Field label="New password">
          <Input type="password" aria-label="New password" autoComplete="new-password" value={password} onChange={(e) => (setPassword(e.target.value), setMessage(null))} />
        </Field>
        <Field label="Type it again">
          <Input type="password" aria-label="Type the new password again" autoComplete="new-password" value={again} onChange={(e) => (setAgain(e.target.value), setMessage(null))} />
        </Field>
        {short && <p className="text-sm text-red-700">Use at least {PASSWORD_MIN} characters.</p>}
        {differ && <p className="text-sm text-red-700">The two do not match.</p>}
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-green-800' : 'text-red-700'}`}>
            {message.text}
          </p>
        )}
        <Button type="submit" className="self-start" disabled={!ready || busy}>
          {busy ? 'Saving…' : 'Save password'}
        </Button>
      </form>
    </Card>
  )
}
