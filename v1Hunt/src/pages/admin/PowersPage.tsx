import { useState } from 'react'
import { PowerEmblem } from '../../components/PowerEmblem'
import { Badge, Button, Card, Field, Input, Select, SectionTitle } from '../../components/ui'
import { q } from '../../lib/adminData'
import { rpc, supabase } from '../../lib/supabase'
import { POWER_ORDER } from '../../lib/types'
import type { PowerRow, TeamPowerRow, TeamRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { ErrorLine, PageHeader, RequireEvent } from './shared'

const byOrder = (a: PowerRow, b: PowerRow) => POWER_ORDER.indexOf(a.key) - POWER_ORDER.indexOf(b.key)
const listedOnly = (p: PowerRow) => p.key === 'death_eaters' || p.key === 'head_start'

export function PowersPage() {
  return <RequireEvent>{(event) => <PowersInner eventId={event.id} eventName={event.name} />}</RequireEvent>
}

/** The powers of this event, and which team holds which for how many points. Nothing else. */
function PowersInner({ eventId, eventName }: { eventId: string; eventName: string }) {
  const { data, refresh, error: loadError } = useLive(
    async () => {
      const [powers, teams, held] = await Promise.all([
        q<PowerRow[]>(supabase.from('powers').select('*').eq('event_id', eventId)),
        q<TeamRow[]>(supabase.from('teams').select('*').eq('event_id', eventId).order('name')),
        q<TeamPowerRow[]>(supabase.from('team_powers').select('*').eq('event_id', eventId)),
      ])
      return { powers: [...powers].sort(byOrder), teams, held }
    },
    ['ops'],
  )
  const { busy, error, setError, run } = useAction()
  const powers = data?.powers ?? []
  const teams = data?.teams ?? []

  const [powerId, setPowerId] = useState('')
  const [teamId, setTeamId] = useState('')
  const [points, setPoints] = useState('')
  const power = powers.find((p) => p.id === powerId)

  function pickPower(id: string) {
    setPowerId(id)
    const p = powers.find((x) => x.id === id)
    if (p) setPoints(String(p.default_price))
  }

  async function assign() {
    if (!power || !teamId) return
    const res = await run('assign', () =>
      rpc('admin_set_team_power', {
        p_team: teamId,
        p_power: power.id,
        p_price: Math.max(0, Math.floor(Number(points) || 0)),
        p_uses: power.key === 'skip_queue' ? 1 : power.default_uses,
      }),
    )
    if (res !== undefined) {
      setTeamId('')
      await refresh()
    }
  }

  async function act(key: string, fn: string, held: TeamPowerRow) {
    const res = await run(key, () => rpc(fn, { p_team: held.team_id, p_power: held.power_id }))
    if (res !== undefined) await refresh()
  }

  const rows = (data?.held ?? [])
    .map((h) => ({ h, p: powers.find((p) => p.id === h.power_id), t: teams.find((t) => t.id === h.team_id) }))
    .filter((r): r is { h: TeamPowerRow; p: PowerRow; t: TeamRow } => Boolean(r.p && r.t))
    .sort((a, b) => byOrder(a.p, b.p) || a.t.name.localeCompare(b.t.name))

  return (
    <div className="space-y-6">
      <PageHeader
        title="Powers"
        subtitle={`${eventName}. The powers on offer, and which team holds which. The auction assigns them too, on the Auction tab.`}
      />
      <ErrorLine message={error ?? loadError} />

      <Card className="space-y-3 p-5">
        <SectionTitle>Assign a power</SectionTitle>
        <div className="grid gap-3 md:grid-cols-[1.4fr_1.4fr_0.7fr_auto] md:items-end">
          <Field label="Power">
            <Select value={powerId} onChange={(e) => pickPower(e.target.value)}>
              <option value="">Choose a power</option>
              {powers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Team">
            <Select value={teamId} onChange={(e) => setTeamId(e.target.value)}>
              <option value="">Choose a team</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Points">
            <Input type="number" min={0} value={points} onChange={(e) => setPoints(e.target.value)} />
          </Field>
          <Button loading={busy === 'assign'} disabled={!power || !teamId || points === ''} onClick={() => void assign()}>
            Assign
          </Button>
        </div>
        <p className="text-xs text-parch-500">The points are deducted from the team now. Assigning the same pair again changes the price.</p>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 pt-4">
          <SectionTitle>Held by teams</SectionTitle>
        </div>
        <ul className="mt-3 divide-y divide-ink-700">
          {rows.length === 0 && <li className="px-5 py-4 text-sm text-parch-500">No team holds a power yet.</li>}
          {rows.map(({ h, p, t }) => (
            <li key={h.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <PowerEmblem kind={p.key} rem={2.2} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm text-parch-50">
                  {p.name} <span className="text-parch-500">→</span> <span className="text-gold-200">{t.name}</span>
                </div>
                <div className="text-xs text-parch-500">
                  {h.price} points · {h.uses_left}/{h.uses_total} uses left
                </div>
              </div>
              <div className="flex gap-2">
                {listedOnly(p) && (
                  <Button size="sm" variant="secondary" disabled={h.uses_left === 0} loading={busy === `use:${h.id}`} onClick={() => void act(`use:${h.id}`, 'admin_redeem_power', h)}>
                    Mark used
                  </Button>
                )}
                <Button size="sm" variant="ghost" loading={busy === `rm:${h.id}`} onClick={() => void act(`rm:${h.id}`, 'admin_remove_team_power', h)}>
                  Remove &amp; refund
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="overflow-hidden">
        <div className="px-5 pt-4">
          <SectionTitle>The powers of this event</SectionTitle>
        </div>
        <ul className="mt-3 divide-y divide-ink-700">
          {powers.length === 0 && (
            <li className="px-5 py-4 text-sm text-parch-500">
              This event has no powers yet. Run migrations 0007, 0009 and 0010, or create a fresh event.
            </li>
          )}
          {powers.map((p) => (
            <PowerRule key={p.id} power={p} onSaved={refresh} setError={setError} />
          ))}
        </ul>
      </Card>
    </div>
  )
}

/** One power, as a single compact row: what it is called, what it says, its usual price and uses. */
function PowerRule({
  power,
  onSaved,
  setError,
}: {
  power: PowerRow
  onSaved: () => Promise<void>
  setError: (m: string | null) => void
}) {
  const [d, setD] = useState(power)
  const [busy, setBusy] = useState(false)
  const dirty = JSON.stringify(d) !== JSON.stringify(power)

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await q(
        supabase
          .from('powers')
          .update({ name: d.name, description: d.description, default_price: d.default_price, default_uses: d.default_uses })
          .eq('id', power.id),
      )
      await onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="grid items-center gap-3 px-5 py-3 md:grid-cols-[auto_1fr_2fr_5rem_4.5rem_auto]">
      <PowerEmblem kind={power.key} rem={2.2} />
      <div className="space-y-1">
        <Input value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} aria-label="Name" />
        {listedOnly(power) && <Badge tone="grey">listed only</Badge>}
      </div>
      <Input value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} aria-label="Description shown to teams" />
      <Input type="number" min={0} value={d.default_price} onChange={(e) => setD({ ...d, default_price: Number(e.target.value) })} aria-label="Usual price" title="Usual price" />
      <Input
        type="number"
        min={1}
        value={power.key === 'skip_queue' ? 1 : d.default_uses}
        readOnly={power.key === 'skip_queue'}
        onChange={(e) => setD({ ...d, default_uses: Number(e.target.value) })}
        aria-label="Uses"
        title={power.key === 'skip_queue' ? 'Can only be used once' : 'Uses'}
      />
      <Button size="sm" loading={busy} disabled={!dirty} onClick={() => void save()}>
        Save
      </Button>
    </li>
  )
}
