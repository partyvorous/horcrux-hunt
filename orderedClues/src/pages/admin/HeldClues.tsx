import { useEffect, useMemo, useState } from 'react'
import { Badge, Button, Card, ConfirmModal, SectionTitle } from '../../components/ui'
import { q } from '../../lib/adminData'
import { rpc, supabase } from '../../lib/supabase'
import type { ClusterRow, LocationGrantRow, LocationRow, StateRow, TeamRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { ErrorLine } from './shared'

type HeldState = Pick<StateRow, 'team_id' | 'location_id' | 'status'>

/**
 * Clues the control room holds back ("The control room unlocks it" on the Hunt tab). Each one lists the
 * teams that have it, can open it for every team at once, or for one team, and can seal it again for a
 * team that has not started it. Shows nothing when no clue is held.
 */
export function HeldClues({
  eventId,
  clusters,
  locations,
  teams,
}: {
  eventId: string
  clusters: ClusterRow[]
  locations: LocationRow[]
  teams: TeamRow[]
}) {
  // every sealed clue whose rule is "the control room unlocks it", in hunt order
  const held = useMemo(() => {
    const clusterPos = new Map(clusters.map((c) => [c.id, c.position]))
    return locations
      .filter((l) => l.is_locked && l.open_rule === 'admin')
      .sort(
        (a, b) =>
          (clusterPos.get(a.cluster_id) ?? 0) - (clusterPos.get(b.cluster_id) ?? 0) || a.position - b.position,
      )
  }, [clusters, locations])
  const heldIds = held.map((l) => l.id).join(',')

  const { data, refresh, error: loadError } = useLive(
    async () => {
      const ids = heldIds ? heldIds.split(',') : []
      if (ids.length === 0) return { grants: [] as LocationGrantRow[], states: [] as HeldState[] }
      const [grants, states] = await Promise.all([
        q<LocationGrantRow[]>(supabase.from('location_grants').select('*').eq('event_id', eventId)),
        q<HeldState[]>(supabase.from('team_location_state').select('team_id,location_id,status').eq('event_id', eventId).in('location_id', ids)),
      ])
      return { grants, states }
    },
    ['ops', 'global'],
    { pollMs: 10000, minGapMs: 3000, enabled: held.length > 0 },
  )
  // the Hunt tab changed which clues are held: read the grants again
  useEffect(() => {
    if (heldIds) void refresh()
  }, [heldIds, refresh])
  const { busy, error, run } = useAction()
  const [expanded, setExpanded] = useState<string | null>(null)
  const [confirmAll, setConfirmAll] = useState<LocationRow | null>(null)

  const sortedTeams = useMemo(() => [...teams].sort((a, b) => a.name.localeCompare(b.name)), [teams])
  const granted = useMemo(() => new Set((data?.grants ?? []).map((g) => `${g.team_id}|${g.location_id}`)), [data?.grants])
  const stateOf = useMemo(
    () => new Map((data?.states ?? []).map((s) => [`${s.team_id}|${s.location_id}`, s.status])),
    [data?.states],
  )

  if (held.length === 0) return null

  const clueLabel = (loc: LocationRow) =>
    `Clue ${locations.filter((l) => l.cluster_id === loc.cluster_id && l.position <= loc.position).length}`
  const clusterName = (loc: LocationRow) => clusters.find((c) => c.id === loc.cluster_id)?.name ?? ''
  /** teams that have no row and no grant for this clue: the ones "Unlock for all" would open it for */
  const missingFor = (loc: LocationRow) =>
    sortedTeams.filter((t) => !granted.has(`${t.id}|${loc.id}`) && !stateOf.has(`${t.id}|${loc.id}`))

  async function act(key: string, fn: () => Promise<unknown>) {
    const res = await run(key, fn)
    await refresh()
    return res
  }

  return (
    <Card className="space-y-3 p-4">
      <SectionTitle aside={<Badge tone="amber">{held.length} held</Badge>}>Held clues</SectionTitle>
      <p className="text-xs text-parch-500">
        These clues never open by themselves. Open one for every team when you are ready, or for a single team. Teams are
        told when a clue is opened for them.
      </p>
      <ErrorLine message={error ?? loadError} />
      {held.map((loc) => {
        const missing = missingFor(loc)
        const open = expanded === loc.id
        const have = sortedTeams.length - missing.length
        return (
          <div key={loc.id} className="space-y-2 rounded-md border border-ink-600 bg-ink-900/60 px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm text-parch-50">
                  {clueLabel(loc)} · {loc.name}
                </div>
                <div className="truncate text-xs text-parch-500">{clusterName(loc)}</div>
              </div>
              <Badge tone={missing.length === 0 ? 'green' : 'grey'}>
                {have} of {sortedTeams.length} teams
              </Badge>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                loading={busy === `all:${loc.id}`}
                disabled={missing.length === 0}
                onClick={() => setConfirmAll(loc)}
              >
                Unlock for all teams
              </Button>
              <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setExpanded(open ? null : loc.id)}>
                {open ? 'Hide teams' : 'Teams'}
              </Button>
            </div>
            {open && (
              <ul className="space-y-1.5">
                {sortedTeams.length === 0 && <li className="text-sm text-parch-500">No teams yet.</li>}
                {sortedTeams.map((t) => {
                  const key = `${t.id}|${loc.id}`
                  const status = stateOf.get(key)
                  const hasGrant = granted.has(key)
                  return (
                    <li key={t.id} className="flex items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1 truncate text-parch-100">{t.name}</span>
                      {status === 'completed' ? (
                        <Badge tone="green">Completed</Badge>
                      ) : status === 'skipped' ? (
                        <Badge tone="red">Skipped</Badge>
                      ) : status === 'heading' || status === 'reached' || status === 'serving' ? (
                        <Badge tone="gold">In progress</Badge>
                      ) : status === 'unlocked' ? (
                        <Badge tone="blue">Open</Badge>
                      ) : hasGrant ? (
                        <>
                          <Badge tone="blue">Unlocked</Badge>
                          <Button
                            size="sm"
                            variant="ghost"
                            loading={busy === `lock:${key}`}
                            title="Seal it again. Only possible until the team heads there."
                            onClick={() => void act(`lock:${key}`, () => rpc('admin_lock_location', { p_team: t.id, p_location: loc.id }))}
                          >
                            Lock again
                          </Button>
                        </>
                      ) : (
                        <>
                          <Badge tone="grey">Sealed</Badge>
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={busy === `one:${key}`}
                            onClick={() => void act(`one:${key}`, () => rpc('admin_unlock_location', { p_team: t.id, p_location: loc.id }))}
                          >
                            Unlock
                          </Button>
                        </>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )
      })}

      <ConfirmModal
        open={confirmAll !== null}
        title={confirmAll ? `Unlock ${clueLabel(confirmAll)} for all teams?` : ''}
        body={
          confirmAll && (
            <>
              <strong className="text-gold-300">{confirmAll.name}</strong> opens for the {missingFor(confirmAll).length}{' '}
              {missingFor(confirmAll).length === 1 ? 'team' : 'teams'} that do not have it yet. Each is told that a sealed clue
              has been opened for it.
            </>
          )
        }
        confirmLabel="Unlock for all"
        onClose={() => setConfirmAll(null)}
        onConfirm={() => {
          const loc = confirmAll
          setConfirmAll(null)
          if (loc) void act(`all:${loc.id}`, () => rpc('admin_unlock_location_all', { p_location: loc.id }))
        }}
      />
    </Card>
  )
}
