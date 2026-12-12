import { useState } from 'react'
import { Badge, Button, Card, ConfirmModal, Field, Input, Modal } from '../../components/ui'
import { rpc } from '../../lib/supabase'
import type { Roster, RosterMember, RosterTeam } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { DeleteTeamModal } from './DeleteTeamModal'
import { ErrorLine, PageHeader, RequireEvent } from './shared'
import { TrackingSwitch } from './TrackingSwitch'

export function RosterPage() {
  return <RequireEvent>{(event) => <Inner eventId={event.id} eventName={event.name} />}</RequireEvent>
}

function ago(iso: string | null, now: string) {
  if (!iso) return 'never'
  const s = Math.max(0, Math.round((new Date(now).getTime() - new Date(iso).getTime()) / 1000))
  if (s < 90) return `${s} s ago`
  if (s < 5400) return `${Math.round(s / 60)} min ago`
  return `${Math.round(s / 3600)} h ago`
}

const statusLook: Record<RosterMember['status'], { tone: 'green' | 'red' | 'grey' | 'amber' | 'blue'; label: string }> = {
  online: { tone: 'green', label: 'Online' },
  offline: { tone: 'red', label: 'Cannot be reached' },
  waiting: { tone: 'amber', label: 'Not heard yet' },
  excused: { tone: 'grey', label: 'Not tracked' },
  untracked: { tone: 'grey', label: 'Tracking off' },
}

type ReasonTarget = { kind: 'team'; team: RosterTeam } | { kind: 'all' }

/**
 * Everyone who has joined each team, whether they can be reached, whether the team is together,
 * and whether the team is allowed to play. A team put on hold is blocked, with the reason shown.
 */
function Inner({ eventId, eventName }: { eventId: string; eventName: string }) {
  const [checking, setChecking] = useState(false)
  const { data, refresh, error: loadError } = useLive(
    () => rpc<Roster>('admin_roster', { p_event: eventId }),
    ['ops'],
    { pollMs: checking ? 4000 : 15000, minGapMs: 5000 },
  )
  const { busy, error, run } = useAction()
  const [reasonFor, setReasonFor] = useState<ReasonTarget | null>(null)
  const [reason, setReason] = useState('')
  const [removing, setRemoving] = useState<{ member: RosterMember; team: RosterTeam } | null>(null)
  const [deletingTeam, setDeletingTeam] = useState<RosterTeam | null>(null)

  const teams = data?.teams ?? []
  const anyChecking = teams.some((t) => t.checking)
  if (anyChecking !== checking) setChecking(anyChecking)
  const now = data?.server_time ?? new Date().toISOString()
  const activeCount = teams.filter((t) => t.active).length

  async function act(key: string, fn: string, args: Record<string, unknown>) {
    const res = await run(key, () => rpc(fn, args))
    if (res !== undefined) await refresh()
    return res !== undefined
  }

  async function confirmRemove() {
    if (!removing) return
    const id = removing.member.id
    setRemoving(null)
    await act(`remove:${id}`, 'admin_remove_member', { p_member: id })
  }

  async function confirmHold() {
    if (!reasonFor) return
    const ok =
      reasonFor.kind === 'all'
        ? await act('hold:all', 'admin_set_all_teams_active', { p_event: eventId, p_active: false, p_reason: reason })
        : await act(`hold:${reasonFor.team.id}`, 'admin_set_team_active', { p_team: reasonFor.team.id, p_active: false, p_reason: reason })
    if (ok) {
      setReasonFor(null)
      setReason('')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Roster"
        subtitle={`${eventName}. Who has joined each team, who can be reached, and whether each team is together and allowed to play.`}
        actions={<TrackingSwitch />}
      />
      <ErrorLine message={error ?? loadError} />

      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="mr-auto text-sm text-parch-300">
          {activeCount} of {teams.length} teams are playing.
        </div>
        <Button
          variant="secondary"
          loading={busy === 'check:all'}
          disabled={!data?.tracking}
          onClick={() => void act('check:all', 'admin_check_together', { p_event: eventId })}
        >
          Check every team is together
        </Button>
        <Button
          variant="secondary"
          loading={busy === 'nudge:all'}
          disabled={!data?.tracking}
          onClick={() => void act('nudge:all', 'admin_push_login_reminder', { p_event: eventId })}
        >
          Push reminder to teams with unreachable members
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            setReason('The hunt has not started yet.')
            setReasonFor({ kind: 'all' })
          }}
        >
          Hold all teams
        </Button>
        <Button loading={busy === 'start:all'} onClick={() => void act('start:all', 'admin_set_all_teams_active', { p_event: eventId, p_active: true })}>
          Start the hunt (activate all)
        </Button>
      </Card>

      {teams.length === 0 && <p className="text-sm text-parch-500">No teams yet.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {teams.map((t) => (
          <Card key={t.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-lg text-gold-300">{t.name}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Badge tone={t.active ? 'green' : 'red'}>{t.active ? 'Playing' : 'On hold'}</Badge>
                  {data?.tracking && <TogetherBadge team={t} now={now} />}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy === `check:${t.id}` || t.checking}
                  disabled={!data?.tracking || !t.active}
                  onClick={() => void act(`check:${t.id}`, 'admin_check_together', { p_event: eventId, p_team: t.id })}
                >
                  Check together
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy === `nudge:${t.id}`}
                  disabled={!data?.tracking || !t.active}
                  title="Pops up on the team's screens: please log back in or the team might get blocked"
                  onClick={() => void act(`nudge:${t.id}`, 'admin_push_login_reminder', { p_event: eventId, p_team: t.id })}
                >
                  Push notification
                </Button>
                {t.active ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      setReason('')
                      setReasonFor({ kind: 'team', team: t })
                    }}
                  >
                    Put on hold
                  </Button>
                ) : (
                  <Button size="sm" loading={busy === `hold:${t.id}`} onClick={() => void act(`hold:${t.id}`, 'admin_set_team_active', { p_team: t.id, p_active: true })}>
                    Activate
                  </Button>
                )}
              </div>
            </div>

            {!t.active && t.inactive_reason && (
              <p className="rounded-md border border-crimson-500/40 bg-crimson-600/10 px-3 py-2 text-sm text-parch-100">
                {t.inactive_reason}
              </p>
            )}

            {t.together_detail && t.together_state !== 'unknown' && data?.tracking && (
              <ul className="space-y-1 text-sm">
                {t.together_detail.groups.map((g, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-1.5">
                    <Badge tone={t.together_state === 'apart' ? 'amber' : 'green'}>
                      {t.together_state === 'apart' ? `Group ${i + 1}` : 'Together'}
                    </Badge>
                    <span className="text-parch-100">{g.join(', ')}</span>
                  </li>
                ))}
                {t.together_detail.silent.length > 0 && (
                  <li className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="grey">No answer</Badge>
                    <span className="text-parch-300">{t.together_detail.silent.join(', ')}</span>
                  </li>
                )}
              </ul>
            )}

            <div className="rule" />
            {t.members.length === 0 && <p className="text-sm text-parch-500">Nobody has logged in for this team yet.</p>}
            <ul className="space-y-2">
              {t.members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate text-parch-50">
                    {m.name} <span className="text-xs text-parch-500">{m.phone}</span>
                  </span>
                  <Badge tone={statusLook[m.status].tone}>{statusLook[m.status].label}</Badge>
                  <span className="w-20 text-right text-xs text-parch-500">
                    {m.status === 'untracked' ? '' : ago(m.last_ping_at, now)}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    loading={busy === `remove:${m.id}`}
                    title={`Remove ${m.name} from ${t.name}`}
                    onClick={() => setRemoving({ member: m, team: t })}
                  >
                    Remove
                  </Button>
                  {m.excuse && (
                    <span className="flex w-full items-center justify-between gap-2 text-xs text-parch-300">
                      {m.excuse}
                      <Button size="sm" variant="ghost" loading={busy === `track:${m.id}`} onClick={() => void act(`track:${m.id}`, 'admin_clear_excuse', { p_member: m.id })}>
                        Track again
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
            <div className="flex justify-end pt-1">
              <Button size="sm" variant="ghost" title={`Delete ${t.name} for good`} onClick={() => setDeletingTeam(t)}>
                Delete team
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <DeleteTeamModal team={deletingTeam} onClose={() => setDeletingTeam(null)} onDeleted={refresh} />

      <ConfirmModal
        open={Boolean(removing)}
        danger
        title={removing ? `Remove ${removing.member.name}?` : ''}
        body={
          removing && (
            <>
              <strong className="text-gold-300">{removing.member.name}</strong> is taken off{' '}
              <strong className="text-gold-300">{removing.team.name}</strong> and logged out of the app. Their number is free
              to join again, here or in another team. Their teammates are told.
            </>
          )
        }
        confirmLabel="Remove"
        onClose={() => setRemoving(null)}
        onConfirm={() => void confirmRemove()}
      />

      <Modal
        open={Boolean(reasonFor)}
        onClose={() => setReasonFor(null)}
        title={reasonFor?.kind === 'all' ? 'Hold every team' : reasonFor?.kind === 'team' ? `Put ${reasonFor.team.name} on hold` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setReasonFor(null)}>
              Cancel
            </Button>
            <Button variant="danger" disabled={!reason.trim()} loading={Boolean(busy?.startsWith('hold'))} onClick={() => void confirmHold()}>
              Put on hold
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Field label="Reason" hint="The team sees this on a screen that blocks everything else.">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          </Field>
          <ErrorLine message={error} />
        </div>
      </Modal>
    </div>
  )
}

function TogetherBadge({ team, now }: { team: RosterTeam; now: string }) {
  if (team.checking) return <Badge tone="blue">Checking…</Badge>
  if (team.together_state === 'together') return <Badge tone="green">Together · {ago(team.together_checked_at, now)}</Badge>
  if (team.together_state === 'apart') return <Badge tone="amber">Not together · {ago(team.together_checked_at, now)}</Badge>
  return <Badge tone="grey">Not checked yet</Badge>
}

