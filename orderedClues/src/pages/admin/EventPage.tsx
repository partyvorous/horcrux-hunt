import { useEffect, useState } from 'react'
import { Badge, Button, Card, ConfirmModal, Field, Input, Notice, SectionTitle, Select } from '../../components/ui'
import { downloadCsv, q } from '../../lib/adminData'
import { errorMessage, rpc, supabase } from '../../lib/supabase'
import type { EventRow, EventSettings, StandingRow } from '../../lib/types'
import { DEFAULT_SETTINGS } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useAdmin } from './AdminContext'
import { ErrorLine, PageHeader } from './shared'

export function EventPage() {
  const { events, event, liveEvent, setEventId, refreshEvents } = useAdmin()
  const { busy, error, setError, run } = useAction()
  const [name, setName] = useState('')
  const [cloneFrom, setCloneFrom] = useState<string>('')
  const [confirm, setConfirm] = useState<null | { kind: 'reset' | 'delete' | 'live' | 'offline'; ev: EventRow }>(null)
  const [typed, setTyped] = useState('')

  async function create() {
    const trimmed = name.trim()
    if (!trimmed) return
    const id = await run('create', async () => {
      if (cloneFrom) return rpc<string>('admin_clone_event', { p_src: cloneFrom, p_name: trimmed })
      const rows = await q<{ id: string }[]>(supabase.from('events').insert({ name: trimmed }).select('id'))
      return rows[0].id
    })
    if (id) {
      setName('')
      setCloneFrom('')
      await refreshEvents()
      setEventId(id)
    }
  }

  async function confirmAction() {
    if (!confirm) return
    const { kind, ev } = confirm
    const result = await run(kind, async () => {
      if (kind === 'reset') await rpc('admin_reset_event', { p_event: ev.id })
      if (kind === 'delete') await q(supabase.from('events').delete().eq('id', ev.id))
      if (kind === 'live') await rpc('admin_set_active_event', { p_event: ev.id })
      if (kind === 'offline') await rpc('admin_set_active_event', { p_event: null })
      return true
    })
    if (result) {
      setConfirm(null)
      setTyped('')
      await refreshEvents()
    }
  }

  async function exportStandings(ev: EventRow) {
    const rows = await run('export', () =>
      q<StandingRow[]>(supabase.from('team_standings').select('*').eq('event_id', ev.id).order('points', { ascending: false })),
    )
    if (rows) downloadCsv(`${ev.name}-standings.csv`, [['Rank', 'Team', 'Points'], ...rows.map((r, i) => [i + 1, r.name, r.points])])
  }

  const needsTyping = confirm?.kind === 'reset' || confirm?.kind === 'delete'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Event"
        subtitle="Each day of the hunt is its own event. Teams, points and progress never mix between events."
      />
      <ErrorLine message={error} />

      <Card className="space-y-4 p-5">
        <SectionTitle>New event</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Name">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="The Horcrux Hunt · Day 2" />
          </Field>
          <Field label="Copy hunt content from" hint="Clusters, locations, clues, hints, missions, passwords and settings. Teams are not copied.">
            <select
              value={cloneFrom}
              onChange={(e) => setCloneFrom(e.target.value)}
              className="w-full rounded-md border border-ink-600 bg-ink-900 px-3 py-2.5 text-sm text-parch-50"
            >
              <option value="">Start empty</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
            </select>
          </Field>
          <Button loading={busy === 'create'} disabled={!name.trim()} onClick={() => void create()}>
            Create event
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        <ul className="divide-y divide-ink-700">
          {events.length === 0 && <li className="p-5 text-sm text-parch-500">No events yet.</li>}
          {events.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-display text-base text-parch-50">{e.name}</span>
                  {e.is_active && <Badge tone="green">Live</Badge>}
                  {event?.id === e.id && <Badge tone="gold">Editing</Badge>}
                </div>
                <div className="text-xs text-parch-500">Created {new Date(e.created_at).toLocaleString()}</div>
              </div>
              <div className="flex flex-wrap gap-2">
                {event?.id !== e.id && (
                  <Button size="sm" variant="ghost" onClick={() => setEventId(e.id)}>
                    Edit this event
                  </Button>
                )}
                <Button size="sm" variant="ghost" loading={busy === 'export'} onClick={() => void exportStandings(e)}>
                  Export standings
                </Button>
                {e.is_active ? (
                  <Button size="sm" variant="secondary" onClick={() => setConfirm({ kind: 'offline', ev: e })}>
                    Take offline
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => setConfirm({ kind: 'live', ev: e })}>
                    Make live
                  </Button>
                )}
                <Button size="sm" variant="secondary" onClick={() => setConfirm({ kind: 'reset', ev: e })}>
                  Reset
                </Button>
                <Button size="sm" variant="danger" onClick={() => setConfirm({ kind: 'delete', ev: e })}>
                  Delete
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {event && <SettingsForm event={event} onSaved={refreshEvents} setError={setError} />}

      <ConfirmModal
        open={Boolean(confirm)}
        danger={confirm?.kind === 'reset' || confirm?.kind === 'delete'}
        title={
          confirm?.kind === 'reset'
            ? `Reset ${confirm.ev.name}?`
            : confirm?.kind === 'delete'
              ? `Delete ${confirm.ev.name}?`
              : confirm?.kind === 'live'
                ? `Make ${confirm?.ev.name} live?`
                : 'Take the hunt offline?'
        }
        body={
          <div className="space-y-3">
            {confirm?.kind === 'reset' && (
              <p>
                This erases all points, progress, queues, hints used, powers bought and notifications for this event.
                Every player is also removed from their team, so the roster starts empty and everyone logs in again. Teams,
                passwords, clues and settings are kept. Export the standings first if you need them.
              </p>
            )}
            {confirm?.kind === 'delete' && (
              <p>This permanently deletes the event with its teams, hunt content and results. It cannot be undone.</p>
            )}
            {confirm?.kind === 'live' && (
              <p>
                Players and volunteers will log into this event.
                {liveEvent && liveEvent.id !== confirm.ev.id && ` ${liveEvent.name} will stop being live.`} Volunteers will
                pick their locations again.
              </p>
            )}
            {confirm?.kind === 'offline' && <p>Players and volunteers will no longer be able to log in or act.</p>}
            {needsTyping && (
              <Field label={`Type "${confirm?.ev.name}" to confirm`}>
                <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
              </Field>
            )}
          </div>
        }
        confirmLabel={confirm?.kind === 'reset' ? 'Reset event' : confirm?.kind === 'delete' ? 'Delete' : 'Confirm'}
        busy={Boolean(busy && confirm && busy === confirm.kind)}
        onClose={() => {
          setConfirm(null)
          setTyped('')
        }}
        onConfirm={() => {
          if (needsTyping && typed.trim() !== confirm?.ev.name) {
            setError('The typed name does not match.')
            return
          }
          void confirmAction()
        }}
      />
    </div>
  )
}

function NumField({ label, value, onChange, hint }: { label: string; value: number; onChange: (n: number) => void; hint?: string }) {
  return (
    <Field label={label} hint={hint}>
      <Input type="number" value={Number.isFinite(value) ? value : 0} onChange={(e) => onChange(Number(e.target.value))} />
    </Field>
  )
}

function SettingsForm({
  event,
  onSaved,
  setError,
}: {
  event: EventRow
  onSaved: () => Promise<void>
  setError: (m: string | null) => void
}) {
  const [s, setS] = useState<EventSettings>({ ...DEFAULT_SETTINGS, ...event.settings })
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setS({ ...DEFAULT_SETTINGS, ...event.settings })
  }, [event.id, event.settings])

  async function save() {
    setBusy(true)
    setError(null)
    try {
      await q(supabase.from('events').update({ settings: s }).eq('id', event.id))
      await onSaved()
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const set = <K extends keyof EventSettings>(k: K, v: EventSettings[K]) => setS((cur) => ({ ...cur, [k]: v }))

  return (
    <Card className="space-y-5 p-5">
      <SectionTitle aside={<span className="text-xs text-parch-500">Settings for {event.name}</span>}>
        Points &amp; rules
      </SectionTitle>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <NumField label="Initial points" value={s.initial_points} onChange={(n) => set('initial_points', n)} hint="Every team starts here, before buying powers." />
        <NumField label="Skip penalty" value={s.skip_penalty} onChange={(n) => set('skip_penalty', n)} hint="Per skipped clue when unlocking a sealed one." />
        <NumField label="Standing reveals per team" value={s.standing_max_uses} onChange={(n) => set('standing_max_uses', n)} />
        <NumField label="Standing reveal cluster #" value={s.standing_cluster_position} onChange={(n) => set('standing_cluster_position', n)} hint="Only usable while this cluster is live." />
      </div>
      <div>
        <div className="mb-2 text-xs font-medium uppercase tracking-wider text-parch-300">Points deducted per hint</div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {s.hint_costs.map((c, i) => (
            <NumField
              key={i}
              label={`Hint ${i + 1}`}
              value={c}
              onChange={(n) => set('hint_costs', s.hint_costs.map((x, j) => (j === i ? n : x)))}
            />
          ))}
        </div>
        <p className="mt-1 text-xs text-parch-500">Hints beyond the fourth use the Hint 4 cost.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <NumField label="Snatch budget (total)" value={s.snatch_total} onChange={(n) => set('snatch_total', n)} />
        <NumField label="Snatch max per team" value={s.snatch_max_per_team} onChange={(n) => set('snatch_max_per_team', n)} />
      </div>
      <div>
        <div className="mb-2 text-xs font-medium uppercase tracking-wider text-parch-300">Location rules</div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Check arrival with GPS">
            <Select value={s.location_check} onChange={(e) => set('location_check', Number(e.target.value))}>
              <option value={1}>On</option>
              <option value={0}>Off (a tap is enough)</option>
            </Select>
          </Field>
          <NumField label="Members who must be there" value={s.reach_min_members} onChange={(n) => set('reach_min_members', n)} hint="Counted from phones that report a position." />
          <NumField
            label="Freeze power: minutes"
            value={Math.round(s.freeze_duration_s / 60)}
            onChange={(n) => set('freeze_duration_s', Math.max(Math.round(n), 1) * 60)}
            hint="How long a rival's Freeze lasts."
          />
          <NumField label="Freeze: penalty" value={s.freeze_penalty} onChange={(n) => set('freeze_penalty', n)} hint="Points, for moving while frozen." />
          <NumField label="Freeze: allowed drift (m)" value={s.freeze_radius_m} onChange={(n) => set('freeze_radius_m', n)} />
          <NumField label="Freeze: penalty cooldown (s)" value={s.freeze_cooldown_s} onChange={(n) => set('freeze_cooldown_s', n)} />
        </div>
      </div>
      <div>
        <div className="mb-2 text-xs font-medium uppercase tracking-wider text-parch-300">Tracking and togetherness</div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Tracking" hint="Off stops every phone from reporting. Also on the Roster tab.">
            <Select value={s.tracking_enabled} onChange={(e) => set('tracking_enabled', Number(e.target.value))}>
              <option value={1}>On</option>
              <option value={0}>Off (no pings, no checks)</option>
            </Select>
          </Field>
          <NumField label="Together within (m)" value={s.together_radius_m} onChange={(n) => set('together_radius_m', n)} hint="People closer than this count as together." />
          <NumField label="Check every (s)" value={s.together_interval_s} onChange={(n) => set('together_interval_s', n)} hint="0 = only when you press the button." />
          <NumField label="Flag a silent member after (s)" value={s.offline_after_s} onChange={(n) => set('offline_after_s', n)} hint="The whole team is told." />
        </div>
      </div>
      <div className="flex items-center gap-3">
        <Button loading={busy} onClick={() => void save()}>
          Save settings
        </Button>
        {saved && <span className="text-sm text-emerald-400">Saved</span>}
      </div>
      <Notice tone="info">
        Changing initial points shifts every team's balance immediately, since points are calculated from this value plus the ledger.
      </Notice>
    </Card>
  )
}
