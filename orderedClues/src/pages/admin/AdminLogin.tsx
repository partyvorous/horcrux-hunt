import { useState } from 'react'
import type { FormEvent } from 'react'
import { AuthShell, Button, Field, Input, Notice } from '../../components/ui'
import { unlockAudio } from '../../lib/sound'
import { supabase } from '../../lib/supabase'

export function AdminLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    unlockAudio()
    setBusy(true)
    setError(null)
    const { error: err } = await supabase.auth.signInWithPassword({ email, password })
    if (err) setError(err.message)
    setBusy(false)
  }

  return (
    <AuthShell>
        <div className="space-y-1 text-center">
          <h1 className="font-display text-xl text-parch-50">Control Room</h1>
          <p className="font-serif text-lg italic text-parch-300">Authorised wizards only</p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Field label="Password">
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </Field>
          {error && <Notice tone="error">{error}</Notice>}
          <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!email || !password}>
            Enter
          </Button>
        </form>
    </AuthShell>
  )
}
