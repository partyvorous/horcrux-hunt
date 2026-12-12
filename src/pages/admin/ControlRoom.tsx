import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, CrownIcon, SnowIcon, WhatsAppIcon } from '../../components/icons'
import { Badge, Button, Card, ConfirmModal, Field, Input, Modal, Notice, SectionTitle, cx } from '../../components/ui'
import { q } from '../../lib/adminData'
import { rpc, supabase } from '../../lib/supabase'
import type { ClusterRow, LocationRow, StandingRow, StateRow, TeamRow, VolunteerRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { HeldClues } from './HeldClues'
import { ErrorLine, PageHeader, RequireEvent } from './shared'
import { TrackingSwitch } from './TrackingSwitch'

export function ControlRoom() {
  return <RequireEvent>{(event) => <Inner eventId={event.id} eventName={event.name} isLive={event.is_active} />}</RequireEvent>
}

function Inner({ eventId, eventName, isLive }: { eventId: string; eventName: string; isLive: boolean }) {
  const { data, refresh, error: loadError } = useLive(
    async () => {
      await rpc('admin_tick') // lifts any freeze whose time is up before we read
      const [clusters, locations, standings, states, volunteers, teams, skipped] = await Promise.all([
        q<ClusterRow[]>(supabase.from('clusters').select('*').eq('event_id', eventId).order('position')),
        q<LocationRow[]>(supabase.from('locations').select('*').eq('event_id', eventId).order('position')),
        q<StandingRow[]>(supabase.from('team_standings').select('*').eq('event_id', eventId)),
        q<StateRow[]>(
          supabase.from('team_location_state').select('*').eq('event_id', eventId).in('status', ['heading', 'reached', 'serving']),
        ),
        q<VolunteerRow[]>(supabase.from('volunteers').select('id,name,phone,location_id')),
        q<TeamRow[]>(supabase.from('teams').select('*').eq('event_id', eventId)),
        // challenges and clues teams skipped (skip_kind and skipped_at come from migration 0028)
        q<StateRow[]>(supabase.from('team_location_state').select('*').eq('event_id', eventId).eq('status', 'skipped')),
      ])
      return { clusters, locations, standings, states, volunteers, teams, skipped }
    },
    ['ops', 'global'],
    { pollMs: 10000, minGapMs: 3000 },
  )
  const { busy, error, run } = useAction()
  const [confirmCluster, setConfirmCluster] = useState<ClusterRow | 'offline' | null>(null)
  const [unlocking, setUnlocking] = useState<StateRow | null>(null)
  const [unlockPoints, setUnlockPoints] = useState('')

  const clusters = data?.clusters ?? []
  const active = clusters.find((c) => c.is_active) ?? null
  const teamName = useMemo(() => new Map((data?.teams ?? []).map((t) => [t.id, t.name])), [data?.teams])
  const teamById = useMemo(() => new Map((data?.teams ?? []).map((t) => [t.id, t])), [data?.teams])
  const ranked = useMemo(() => [...(data?.standings ?? [])].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)), [data?.standings])
  const activeLocs = (data?.locations ?? []).filter((l) => l.cluster_id === active?.id)
  const states = data?.states ?? []

  const act = async (key: string, fn: () => Promise<unknown>) => {
    const r = await run(key, fn)
    await refresh()
    return r
  }

  const arrivals = states
    .filter((s) => s.status === 'heading')
    .sort((a, b) => Number(b.help_requested) - Number(a.help_requested) || String(a.heading_at).localeCompare(String(b.heading_at)))

  // every skipped location, challenges the teams skipped themselves first, then the newest
  const skipped = useMemo(
    () =>
      [...(data?.skipped ?? [])].sort(
        (a, b) =>
          Number((b.skip_kind ?? 'clue') === 'challenge') - Number((a.skip_kind ?? 'clue') === 'challenge') ||
          String(b.skipped_at ?? b.updated_at).localeCompare(String(a.skipped_at ?? a.updated_at)),
      ),
    [data?.skipped],
  )
  const skippedChallenges = skipped.filter((s) => s.skip_kind === 'challenge').length
  const pointsOf = useMemo(() => new Map((data?.standings ?? []).map((t) => [t.team_id, t.points])), [data?.standings])
  const unlockValue = Number(unlockPoints)
  const unlockOk = unlockPoints.trim() !== '' && Number.isInteger(unlockValue) && unlockValue >= 0

  async function unlockSkipped() {
    if (!unlocking || !unlockOk) return
    const s = unlocking
    const res = await act(`unlock:${s.id}`, () =>
      rpc('admin_unlock_skipped', { p_team: s.team_id, p_location: s.location_id, p_points: unlockValue }),
    )
    if (res !== undefined) setUnlocking(null)
  }

  async function reorder(locationId: string, ids: string[], from: number, dir: -1 | 1) {
    const next = [...ids]
    const [moved] = next.splice(from, 1)
    next.splice(from + dir, 0, moved)
    await act(`order:${locationId}`, () => rpc('admin_reorder_queue', { p_location: locationId, p_state_ids: next }))
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Control Room"
        subtitle={
          <>
            {eventName} · {isLive ? 'live, updating in real time' : 'this event is not live. Make it live from the Event tab.'}
          </>
        }
        actions={<TrackingSwitch />}
      />
      <ErrorLine message={error ?? loadError} />

      <Card className="space-y-3 p-5">
        <SectionTitle aside={<Badge tone={active ? 'green' : 'grey'}>{active ? `${active.name} live` : 'No cluster live'}</Badge>}>
          Active cluster
        </SectionTitle>
        <div className="flex flex-wrap gap-2">
          {clusters.length === 0 && <span className="text-sm text-parch-500">Create clusters on the Hunt tab.</span>}
          {clusters.map((c, i) => (
            <Button
              key={c.id}
              variant={c.is_active ? 'primary' : 'secondary'}
              disabled={c.is_active}
              loading={busy === `cluster:${c.id}`}
              onClick={() => setConfirmCluster(c)}
            >
              {i + 1}. {c.name}
            </Button>
          ))}
          {active && (
            <Button variant="ghost" onClick={() => setConfirmCluster('offline')}>
              Close cluster
            </Button>
          )}
        </div>
        <p className="text-xs text-parch-500">Only one cluster is live at a time. Switching releases every volunteer from their location.</p>
      </Card>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        {/* ---------------- queues */}
        <section className="space-y-4">
          <SectionTitle>Queues by volunteer and location</SectionTitle>
          {!active && <Card className="p-6 text-sm text-parch-500">Activate a cluster to see its locations.</Card>}
          {activeLocs.map((loc, idx) => {
            const vol = data?.volunteers.find((v) => v.location_id === loc.id)
            const here = states.filter((s) => s.location_id === loc.id)
            const serving = here.filter((s) => s.status === 'serving')
            const isFrozen = (teamId: string) => Boolean(teamById.get(teamId)?.frozen)
            // frozen teams show last but keep their real place, which returns when the freeze ends
            const queue = here
              .filter((s) => s.status === 'reached')
              .sort((a, b) => Number(isFrozen(a.team_id)) - Number(isFrozen(b.team_id)) || (a.queue_pos ?? 0) - (b.queue_pos ?? 0))
            const movable = queue.filter((s) => !isFrozen(s.team_id))
            const heading = here.filter((s) => s.status === 'heading')
            const queueIds = movable.map((s) => s.id)
            return (
              <Card key={loc.id} className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-[0.22em] text-parch-500">
                      Clue {idx + 1} · Volunteer {vol ? vol.name : 'not stationed'}
                    </div>
                    <h3 className="font-display text-lg text-parch-50">{loc.name}</h3>
                  </div>
                  <div className="flex gap-1.5">
                    {loc.overloaded && <Badge tone="amber">Overloaded</Badge>}
                    {!vol && <Badge tone="red">No volunteer</Badge>}
                    <Badge tone="gold">{serving.length} serving</Badge>
                    <Badge tone="blue">{queue.length} queued</Badge>
                  </div>
                </div>

                {serving.map((s) => (
                  <Row key={s.id} tone="serving" label={teamName.get(s.team_id) ?? '?'} tag="Serving">
                    <Button size="sm" variant="ghost" onClick={() => void act(`rel:${s.id}`, () => rpc('admin_release_state', { p_state: s.id }))}>
                      Remove
                    </Button>
                  </Row>
                ))}
                {queue.map((s) => {
                  const frozen = isFrozen(s.team_id)
                  const i = movable.indexOf(s)
                  return (
                  <Row key={s.id} tone={frozen ? 'frozen' : 'queue'} label={teamName.get(s.team_id) ?? '?'} tag={frozen ? 'Frozen' : s.priority ? `#${i + 1} · skipped` : `#${i + 1}`}>
                    {!frozen && (
                      <>
                        <button aria-label="Move up" disabled={i === 0} onClick={() => void reorder(loc.id, queueIds, i, -1)} className="p-1.5 text-parch-300 disabled:opacity-30">
                          <ArrowUp width={15} height={15} />
                        </button>
                        <button aria-label="Move down" disabled={i === movable.length - 1} onClick={() => void reorder(loc.id, queueIds, i, 1)} className="p-1.5 text-parch-300 disabled:opacity-30">
                          <ArrowDown width={15} height={15} />
                        </button>
                      </>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => void act(`rel:${s.id}`, () => rpc('admin_release_state', { p_state: s.id }))}>
                      Remove
                    </Button>
                  </Row>
                  )
                })}
                {heading.map((s) => (
                  <Row key={s.id} tone="heading" label={teamName.get(s.team_id) ?? '?'} tag="On the way">
                    <Button size="sm" variant="secondary" loading={busy === `reach:${s.team_id}`} onClick={() => void act(`reach:${s.team_id}`, () => rpc('admin_mark_reached', { p_team: s.team_id }))}>
                      Mark reached
                    </Button>
                  </Row>
                ))}
                {here.length === 0 && <p className="text-sm text-parch-500">Quiet. Nobody here.</p>}
              </Card>
            )
          })}
        </section>

        {/* ---------------- leaderboard + arrivals */}
        <section className="space-y-6">
          <Card className="space-y-3 p-4">
            <SectionTitle aside={<Badge tone="amber">{arrivals.filter((a) => a.help_requested).length} need help</Badge>}>
              Arrival desk
            </SectionTitle>
            {arrivals.length === 0 && <p className="text-sm text-parch-500">No team is currently on the road.</p>}
            {arrivals.map((s) => {
              const team = teamById.get(s.team_id)
              const loc = data?.locations.find((l) => l.id === s.location_id)
              return (
                <div
                  key={s.id}
                  className={cx(
                    'space-y-2 rounded-md border px-3 py-2.5',
                    s.help_requested ? 'border-amber-warn/60 bg-amber-warn/10' : 'border-ink-600 bg-ink-900/60',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm text-parch-50">{team?.name}</div>
                      <div className="truncate text-xs text-parch-500">→ {loc?.name}</div>
                    </div>
                    {s.help_requested && <Badge tone="amber">Needs help</Badge>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {team?.whatsapp_url && (
                      <a
                        href={team.whatsapp_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 px-3 py-1.5 text-xs text-emerald-400 hover:bg-emerald-500/10"
                      >
                        <WhatsAppIcon width={13} height={13} /> Group
                      </a>
                    )}
                    <Button size="sm" loading={busy === `reach:${s.team_id}`} onClick={() => void act(`reach:${s.team_id}`, () => rpc('admin_mark_reached', { p_team: s.team_id }))}>
                      Mark reached
                    </Button>
                  </div>
                </div>
              )
            })}
          </Card>

          <HeldClues eventId={eventId} clusters={clusters} locations={data?.locations ?? []} teams={data?.teams ?? []} />

          <Card className="space-y-3 p-4">
            <SectionTitle aside={<Badge tone={skippedChallenges > 0 ? 'red' : 'grey'}>{skippedChallenges} skipped by teams</Badge>}>
              Skipped challenges
            </SectionTitle>
            <p className="text-xs text-parch-500">
              A team that skips a challenge can never open it again. If a volunteer was meant to be there, unlock it for
              the team and take off the points you decide.
            </p>
            {skipped.length === 0 && <p className="text-sm text-parch-500">No team has skipped anything.</p>}
            {skipped.map((s) => {
              const loc = data?.locations.find((l) => l.id === s.location_id)
              const cluster = clusters.find((c) => c.id === loc?.cluster_id)
              const challenge = s.skip_kind === 'challenge'
              return (
                <div key={s.id} className="space-y-2 rounded-md border border-ink-600 bg-ink-900/60 px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm text-parch-50">{teamName.get(s.team_id) ?? '?'}</div>
                      <div className="truncate text-xs text-parch-500">
                        {loc?.name ?? 'A removed location'}
                        {cluster ? ` · ${cluster.name}` : ''}
                      </div>
                      <div className="text-xs text-parch-500">{skippedWhen(s.skipped_at ?? s.updated_at)}</div>
                    </div>
                    <Badge tone={challenge ? 'red' : 'grey'}>{challenge ? 'Skipped the challenge' : 'Skipped to open a later clue'}</Badge>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setUnlockPoints('')
                      setUnlocking(s)
                    }}
                  >
                    Unlock for this team
                  </Button>
                </div>
              )
            })}
          </Card>

          <Card className="space-y-3 p-4">
            <SectionTitle>Leaderboard</SectionTitle>
            <ol className="space-y-1.5">
              {ranked.length === 0 && <li className="text-sm text-parch-500">No teams yet.</li>}
              {ranked.map((t, i) => (
                <li
                  key={t.team_id}
                  className={cx(
                    'flex items-center gap-3 rounded-md border px-3 py-2',
                    t.frozen ? 'border-slate-blue/50 bg-slate-blue/10' : 'border-ink-600 bg-ink-900/60',
                  )}
                >
                  <span className="flex w-6 justify-center font-display text-sm text-parch-300">
                    {i === 0 ? <CrownIcon width={17} height={17} className="text-gold-300" /> : i + 1}
                  </span>
                  <span className="flex-1 truncate text-sm text-parch-100">{t.name}</span>
                  <span className="font-display text-lg text-gold-300">{t.points}</span>
                  <button
                    onClick={() => void act(`freeze:${t.team_id}`, () => rpc('admin_set_frozen', { p_team: t.team_id, p_frozen: !t.frozen }))}
                    aria-label={t.frozen ? `Unfreeze ${t.name}` : `Freeze ${t.name}`}
                    title={t.frozen ? 'Unfreeze' : 'Freeze team'}
                    className={cx(
                      'flex h-8 w-8 items-center justify-center rounded-md border',
                      t.frozen ? 'border-slate-blue bg-slate-blue/20 text-slate-blue' : 'border-ink-600 text-parch-500 hover:text-parch-100',
                    )}
                  >
                    <SnowIcon width={15} height={15} />
                  </button>
                </li>
              ))}
            </ol>
          </Card>
        </section>
      </div>

      <Modal
        open={unlocking !== null}
        onClose={() => setUnlocking(null)}
        title={unlocking ? `Unlock for ${teamName.get(unlocking.team_id) ?? 'this team'}?` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setUnlocking(null)}>
              Cancel
            </Button>
            <Button loading={busy === `unlock:${unlocking?.id}`} disabled={!unlockOk} onClick={() => void unlockSkipped()}>
              {unlockOk ? `Unlock and deduct ${unlockValue} points` : 'Unlock'}
            </Button>
          </>
        }
      >
        {unlocking && (
          <div className="space-y-3">
            <p className="text-sm text-parch-100">
              <strong className="text-parch-50">{data?.locations.find((l) => l.id === unlocking.location_id)?.name ?? 'This location'}</strong>{' '}
              returns to {teamName.get(unlocking.team_id) ?? 'the team'} as an open clue, and they can attempt it again.
            </p>
            <Field
              label="Points to deduct"
              hint={`Whole number, 0 or more. ${teamName.get(unlocking.team_id) ?? 'The team'} has ${pointsOf.get(unlocking.team_id) ?? 0} points now.`}
            >
              <Input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                autoFocus
                value={unlockPoints}
                onChange={(e) => setUnlockPoints(e.target.value)}
                placeholder="For example 40"
              />
            </Field>
            {error && <Notice tone="error">{error}</Notice>}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={confirmCluster !== null}
        title={confirmCluster === 'offline' ? 'Close the live cluster?' : `Make ${confirmCluster?.name} live?`}
        body={
          confirmCluster === 'offline'
            ? 'Players will see that the hunt is between clusters. Volunteers will be released from their locations.'
            : 'Players immediately see this cluster’s clues and are told it is open. Volunteers must pick their new locations again.'
        }
        confirmLabel={confirmCluster === 'offline' ? 'Close cluster' : 'Go live'}
        onClose={() => setConfirmCluster(null)}
        onConfirm={() => {
          const target = confirmCluster
          setConfirmCluster(null)
          if (!target) return
          void act(`cluster:${target === 'offline' ? 'x' : target.id}`, () =>
            rpc('admin_set_active_cluster', { p_event: eventId, p_cluster: target === 'offline' ? null : target.id }),
          )
        }}
      />
    </div>
  )
}

/** "12 Dec, 14:05" for when a team skipped. */
function skippedWhen(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return `Skipped ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`
}

function Row({
  tone,
  label,
  tag,
  children,
}: {
  tone: 'serving' | 'queue' | 'heading' | 'frozen'
  label: string
  tag: string
  children?: React.ReactNode
}) {
  const border =
    tone === 'serving'
      ? 'border-gold-400/50 bg-gold-400/5'
      : tone === 'frozen'
        ? 'border-slate-blue/50 bg-slate-blue/10'
        : tone === 'queue'
          ? 'border-ink-600 bg-ink-900/60'
          : 'border-ink-700 bg-ink-900/30'
  return (
    <div className={cx('flex items-center gap-2 rounded-md border px-3 py-2', border)}>
      <Badge tone={tone === 'serving' ? 'gold' : tone === 'queue' || tone === 'frozen' ? 'blue' : 'grey'}>{tag}</Badge>
      <span className="flex-1 truncate text-sm text-parch-100">{label}</span>
      {children}
    </div>
  )
}
