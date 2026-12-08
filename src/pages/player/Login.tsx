import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { AuthShell, Button, Field, Input, Notice, Select, Spinner } from '../../components/ui'
import { unlockAudio } from '../../lib/sound'
import { errorMessage, rpc } from '../../lib/supabase'
import type { PublicTeams } from '../../lib/types'

export function PlayerLogin({ onLoggedIn }: { onLoggedIn: (token: string) => void }) {
  const [teams, setTeams] = useState<PublicTeams | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [teamId, setTeamId] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    rpc<PublicTeams>('public_teams')
      .then(setTeams)
      .catch((e) => setLoadError(errorMessage(e)))
  }, [])

  const team = useMemo(() => teams?.teams.find((t) => t.id === teamId), [teams, teamId])
  const identified = name.trim().length >= 2 && phone.replace(/\D/g, '').length >= 7 && Boolean(team)

  async function submit(e: FormEvent) {
    e.preventDefault()
    unlockAudio()
    setBusy(true)
    setError(null)
    try {
      const token = await rpc<string>('player_login', {
        p_name: name,
        p_phone: phone,
        p_team: teamId,
        p_password: password,
      })
      onLoggedIn(token)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell
      footer={
        <p className="text-center text-xs text-parch-600">
        Volunteer? <a href="/volunteer" className="text-parch-300 underline">Sign in here</a>
      </p>
      }
    >
        <div className="space-y-1 text-center">
          <h1 className="font-display text-xl text-parch-50">Enter the Hunt</h1>
          <p className="font-serif text-lg italic text-parch-300">
            {teams?.event_name ?? 'Declare yourself, and choose your house.'}
          </p>
        </div>

        {!teams && !loadError && (
          <div className="flex justify-center py-6 text-gold-300">
            <Spinner />
          </div>
        )}
        {loadError && <Notice tone="warning">{loadError}</Notice>}

        {teams && !teams.event_name && (
          <Notice tone="info">No hunt is live right now. Please check back when the event begins.</Notice>
        )}

        {teams && teams.event_name && teams.teams.length === 0 && (
          <Notice tone="info">No teams have been registered yet. Please check back shortly.</Notice>
        )}

        {teams && teams.teams.length > 0 && (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Your name">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                autoComplete="name"
                placeholder="Full name"
              />
            </Field>
            <Field label="Contact number">
              <Input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                inputMode="tel"
                autoComplete="tel"
                placeholder="Mobile number"
              />
            </Field>
            <Field label="Your team">
              <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
                <option value="">Select your team</option>
                {teams.teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>

            {identified && (
              <div className="animate-toast-in space-y-4">
                <div className="rule" />
                <Field
                  label="Team password"
                  hint={
                    <>
                      Team password has been shared with the Team Founder:{' '}
                      <span className="text-gold-300">{team?.founder_name || 'your Team Founder'}</span>
                    </>
                  }
                >
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="off"
                    placeholder="Enter team password"
                    autoFocus
                  />
                </Field>
                {error && <Notice tone="error">{error}</Notice>}
                <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!password}>
                  Begin the Hunt
                </Button>
              </div>
            )}
          </form>
        )}
    </AuthShell>
  )
}
