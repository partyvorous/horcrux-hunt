import { useState } from 'react'
import type { FormEvent } from 'react'
import { AuthShell, Button, Field, Input, Notice, Select, Spinner } from '../../components/ui'
import { errorMessage, rpc } from '../../lib/supabase'
import type { VolunteerLocationChoice } from '../../lib/types'
import { useLive } from '../../lib/useLive'

export function LocationPicker({
  token,
  name,
  onDone,
  onLogout,
}: {
  token: string
  name: string
  onDone: () => void
  onLogout: () => void
}) {
  const { data, loading } = useLive(
    () => rpc<VolunteerLocationChoice>('volunteer_locations', { p_token: token }),
    ['global', 'ops'],
  )
  const [locationId, setLocationId] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await rpc('volunteer_set_location', { p_token: token, p_location: locationId, p_password: password })
      onDone()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
        <div className="space-y-1 text-center">
          <h1 className="font-display text-xl text-parch-50">Where do you stand, {name}?</h1>
          {data?.cluster && <p className="font-serif text-lg italic text-parch-300">{data.cluster.name} is live</p>}
        </div>

        {loading && (
          <div className="flex justify-center py-6 text-gold-300">
            <Spinner />
          </div>
        )}

        {data && !data.cluster && (
          <Notice tone="info">No cluster is live yet. This page updates by itself when the control room opens one.</Notice>
        )}

        {data?.cluster && (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Your location">
              <Select value={locationId} onChange={(e) => setLocationId(e.target.value)}>
                <option value="">Select a location</option>
                {data.locations.map((l) => (
                  <option key={l.id} value={l.id} disabled={l.taken}>
                    {l.name}
                    {l.taken ? ' (taken)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Location password" hint="Given to you by the control room for this location.">
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="off"
              />
            </Field>
            {error && <Notice tone="error">{error}</Notice>}
            <Button type="submit" size="lg" className="w-full" loading={busy} disabled={!locationId || !password}>
              Take position
            </Button>
          </form>
        )}
        <Button variant="ghost" className="w-full" onClick={onLogout}>
          Sign out
        </Button>
    </AuthShell>
  )
}
