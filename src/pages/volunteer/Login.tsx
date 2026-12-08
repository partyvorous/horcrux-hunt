import { useState } from 'react'
import type { FormEvent } from 'react'
import { AuthShell, Button, Field, Input, Notice } from '../../components/ui'
import { unlockAudio } from '../../lib/sound'
import { errorMessage, rpc } from '../../lib/supabase'

export function VolunteerLogin({ onLoggedIn }: { onLoggedIn: (token: string) => void }) {
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    unlockAudio()
    setBusy(true)
    setError(null)
    try {
      const res = await rpc<{ token: string }>('volunteer_login', { p_name: name, p_phone: phone })
      onLoggedIn(res.token)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
        <div className="space-y-1 text-center">
          <h1 className="font-display text-xl text-parch-50">Volunteer Sign-in</h1>
          <p className="font-serif text-lg italic text-parch-300">Guardians of the stages</p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Your name">
            <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Mobile number">
            <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" />
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!name || !phone}>
            Continue
          </Button>
        </form>
    </AuthShell>
  )
}
