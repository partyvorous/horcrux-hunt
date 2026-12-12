import { useState } from 'react'
import { MapIcon, NavIcon, SwapIcon } from '../../components/icons'
import { MapOverlay } from '../../components/MapOverlay'
import { NotificationCenter } from '../../components/NotificationCenter'
import { RichText } from '../../components/RichText'
import { MenuButton, MenuDivider, MenuItem, SideMenu } from '../../components/SideMenu'
import {
  Badge,
  Brand,
  Button,
  Card,
  ConfirmModal,
  FieldBlock,
  Input,
  Modal,
  Notice,
  SectionTitle,
  SoundBanner,
  ToastStack,
} from '../../components/ui'
import { MAX_AWARD, MIN_AWARD, formatSigned, parseAward, pointsWord } from '../../lib/points'
import { syncServerClock } from '../../lib/serverClock'
import { rpc } from '../../lib/supabase'
import type { MapSnapshot, VolunteerState, VolunteerTeamRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { formatClock, formatDuration, missionClockAt, useCountdown, useServerNow } from '../../lib/useCountdown'
import { useLive } from '../../lib/useLive'
import { useNotificationFeed } from '../../lib/useNotificationFeed'

type Located = VolunteerState & { location: NonNullable<VolunteerState['location']> }

export function VolunteerDashboard({
  state,
  token,
  refresh,
  onLogout,
}: {
  state: Located
  token: string
  refresh: () => Promise<void>
  onLogout: () => void
}) {
  const { location } = state
  const teams = state.teams ?? []
  const serving = teams.filter((t) => t.status === 'serving')
  const queue = teams.filter((t) => t.status === 'reached')
  const onTheWay = teams.filter((t) => t.status === 'heading')
  // the server lists frozen teams last. Their real place is kept and comes back when the freeze ends.
  const realPlace = new Map(
    [...queue].sort((a, b) => (a.queue_pos ?? 0) - (b.queue_pos ?? 0)).map((t, i) => [t.team_id, i + 1] as const),
  )
  const activeQueue = queue.filter((t) => !t.frozen)
  // only the team at the front of the line can be served: a team that skipped the queue first, then queue order
  const nextInLine = [...activeQueue].sort(
    (a, b) => Number(b.priority) - Number(a.priority) || (a.queue_pos ?? 0) - (b.queue_pos ?? 0),
  )[0]

  // a timed mission counts down for each team being served, on the server's clock
  const timedLocation = Boolean(location.timed)
  const ticking = serving.some((t) => timedLocation || t.mission_started_at)
  const now = useServerNow(ticking)

  /** a team being served on a staged mission (the server sends the stage fields only then) */
  const isStaged = (t: VolunteerTeamRow) => Boolean(location.staged) && (t.stage_total ?? 0) > 0
  const isLastStage = (t: VolunteerTeamRow) => (t.stage_index ?? 0) >= (t.stage_total ?? 1) - 1

  const { busy, error, setError, run } = useAction()
  const [completing, setCompleting] = useState<VolunteerTeamRow | null>(null)
  const [points, setPoints] = useState('')
  /** the answer to "did the Death Eater sabotage?", asked only where a Death Eater task is tied to this location */
  const [sabotage, setSabotage] = useState<boolean | null>(null)
  const deTasks = location.death_eater_tasks ?? []
  const [confirmSwitch, setConfirmSwitch] = useState(false)
  // what is typed in the points box: a whole number, negative to take points away
  const awardValue = parseAward(points)
  const awardOk = awardValue !== null && awardValue >= MIN_AWARD && awardValue <= MAX_AWARD
  const awardProblem = `Enter a whole number of points, for example 50 or −20 (from ${formatSigned(MIN_AWARD)} to ${MAX_AWARD}).`
  const [mapOpen, setMapOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)

  const { toasts, dismiss } = useNotificationFeed(state.notifications, {
    storageKey: `hunt.notified.vol.${state.volunteer.id}.${location.id}`,
    chimeKinds: ['incoming', 'announcement'],
  })

  async function act<T>(key: string, fn: () => Promise<T>) {
    const res = await run(key, fn)
    await refresh()
    return res
  }

  async function complete() {
    if (!completing) return
    const value = parseAward(points)
    if (value === null || value < MIN_AWARD || value > MAX_AWARD) {
      setError(awardProblem)
      return
    }
    if (deTasks.length > 0 && sabotage === null) {
      setError('Say whether the Death Eater sabotaged this team.')
      return
    }
    const res = await act(`done:${completing.team_id}`, () =>
      rpc('volunteer_complete', {
        p_token: token,
        p_team: completing.team_id,
        p_points: value,
        p_sabotage: deTasks.length > 0 ? sabotage : null,
      }),
    )
    if (res !== undefined) setCompleting(null)
  }

  return (
    <div className="mx-auto min-h-screen max-w-2xl pb-24">
      <SoundBanner />
      <ToastStack toasts={toasts} onDismiss={dismiss} />

      <header className="sticky top-0 z-30 border-b border-gold-400/15 bg-ink-950/90 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Brand align="left" small />
          <div className="flex items-center gap-2">
            <NotificationCenter items={state.notifications} storageKey={`hunt.read.vol.${state.volunteer.id}.${location.id}`} />
            <MenuButton onClick={() => setMenuOpen(true)} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-3 border-t border-gold-400/10 px-4 py-2.5">
          <div className="min-w-0">
            <div className="truncate text-[10px] uppercase tracking-[0.22em] text-parch-500">{location.cluster_name}</div>
            <h1 className="truncate font-display text-xl leading-tight text-gold-300">{location.name}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {location.map_url && (
              <a
                href={location.map_url}
                target="_blank"
                rel="noreferrer"
                aria-label="Navigate in Google Maps"
                className="inline-flex h-9 items-center gap-1.5 rounded-md bg-gold-400 px-3 text-sm font-medium text-ink-950 hover:bg-gold-300"
              >
                <NavIcon width={16} height={16} /> Navigate
              </a>
            )}
            <Button
              size="sm"
              variant={location.overloaded ? 'danger' : 'secondary'}
              loading={busy === 'overload'}
              onClick={() => void act('overload', () => rpc('volunteer_overload', { p_token: token, p_on: !location.overloaded }))}
            >
              {location.overloaded ? 'Clear overload' : 'Overload'}
            </Button>
          </div>
        </div>
      </header>

      <main className="space-y-6 px-4 pt-5">
        {error && (
          <div onClick={() => setError(null)}>
            <Notice tone="error">{error}</Notice>
          </div>
        )}
        {location.overloaded && (
          <Notice tone="warning">
            Overload is flagged. Teams heading here are warned of long waits. Clear it when things settle.
          </Notice>
        )}

        <details className="frame rounded-xl bg-ink-850/90 p-4">
          <summary className="cursor-pointer font-display text-sm uppercase tracking-[0.2em] text-gold-300">
            Mission at this location
          </summary>
          <div className="mt-3 space-y-2">
            <div className="font-display text-lg text-parch-50">{location.mission_title || 'Untitled mission'}</div>
            {location.staged ? (
              <div className="space-y-1">
                <p className="text-xs text-parch-500">
                  This mission has {location.stage_titles?.length ?? 0} stages. Move each team on one stage at a time.
                </p>
                <ol className="list-decimal space-y-0.5 pl-5 text-sm text-parch-300">
                  {(location.stage_titles ?? []).map((title, i) => (
                    <li key={i}>{title}</li>
                  ))}
                </ol>
              </div>
            ) : location.mission_details ? (
              <RichText html={location.mission_details} className="text-sm text-parch-300" />
            ) : (
              <p className="text-sm text-parch-300">No details set.</p>
            )}
            <p className="text-xs text-parch-500">
              About {location.expected_minutes} min per team · suggested max {location.max_points} pts
            </p>
            {location.timed && (
              <p className="text-xs text-parch-500">
                Timed mission: {(location.reading_seconds ?? 0) > 0 ? `${formatDuration(location.reading_seconds ?? 0)} to read, then ` : ''}
                {formatDuration(location.mission_seconds ?? 0)} to complete. The clock starts when the team reveals the mission.
              </p>
            )}
          </div>
        </details>

        <section className="space-y-3">
          <SectionTitle aside={<Badge tone="gold">{serving.length} serving</Badge>}>Serving now</SectionTitle>
          {serving.length === 0 && (
            <Card className="p-4 text-sm text-parch-500">Nobody is being served. Pick a team from the queue below.</Card>
          )}
          {serving.map((t) => (
            <Card key={t.team_id} className="space-y-3 border-gold-400/50 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="font-display text-lg text-parch-50">{t.name}</div>
                {timedLocation || t.mission_started_at ? (
                  <ServingClock team={t} now={now} />
                ) : (
                  <Badge tone="gold">Challenge revealed to team</Badge>
                )}
              </div>
              {isStaged(t) && <ServingStage team={t} />}
              <div className="flex flex-wrap gap-2">
                {isStaged(t) && !isLastStage(t) ? (
                  <Button
                    loading={busy === `next:${t.team_id}`}
                    disabled={busy !== null || (timedLocation && !t.mission_started_at)}
                    onClick={() =>
                      void act(`next:${t.team_id}`, () =>
                        rpc('volunteer_next_stage', { p_token: token, p_team: t.team_id, p_from: t.stage_index ?? 0 }),
                      )
                    }
                  >
                    Move to next stage
                  </Button>
                ) : (
                  <Button
                    onClick={() => {
                      setPoints(String(location.max_points))
                      setSabotage(null)
                      setError(null)
                      setCompleting(t)
                    }}
                  >
                    Mark stage completed
                  </Button>
                )}
                <Button
                  variant="ghost"
                  loading={busy === `requeue:${t.team_id}`}
                  onClick={() => void act(`requeue:${t.team_id}`, () => rpc('volunteer_requeue', { p_token: token, p_team: t.team_id }))}
                >
                  Back to queue
                </Button>
              </div>
              {isStaged(t) && !isLastStage(t) && timedLocation && !t.mission_started_at && (
                <p className="text-xs text-parch-500">The team has not revealed the mission yet.</p>
              )}
            </Card>
          ))}
        </section>

        <section className="space-y-3">
          <SectionTitle aside={<Badge tone="blue">{queue.length} waiting</Badge>}>Queue</SectionTitle>
          {queue.length === 0 && <Card className="p-4 text-sm text-parch-500">No team is waiting at your location.</Card>}
          <ol className="space-y-2">
            {queue.map((t, i) => (
              <TeamRow
                key={t.team_id}
                team={t}
                index={i + 1}
                busy={busy === `serve:${t.team_id}`}
                minutes={t.frozen ? undefined : (serving.length + (activeQueue.indexOf(t))) * location.expected_minutes}
                returnsTo={t.frozen ? realPlace.get(t.team_id) : undefined}
                onExpire={() => void refresh()}
                canServe={t.team_id === nextInLine?.team_id}
                onServe={() => void act(`serve:${t.team_id}`, () => rpc('volunteer_serve', { p_token: token, p_team: t.team_id }))}
              />
            ))}
          </ol>
        </section>

        <section className="space-y-3">
          <SectionTitle aside={<Badge tone="grey">{onTheWay.length} on the way</Badge>}>On the way</SectionTitle>
          {onTheWay.length === 0 && <Card className="p-4 text-sm text-parch-500">Nobody is heading here right now.</Card>}
          <ul className="space-y-2">
            {onTheWay.map((t) => (
              <TeamRow
                key={t.team_id}
                team={t}
                busy={false}
                onExpire={() => void refresh()}
              />
            ))}
          </ul>
        </section>

        {(state.completed?.length ?? 0) > 0 && (
          <section className="space-y-3">
            <SectionTitle>Recently completed</SectionTitle>
            <ul className="space-y-1.5">
              {state.completed?.map((c) => (
                <li
                  key={`${c.team_id}-${c.at}`}
                  className="flex items-center justify-between rounded-md border border-ink-600 bg-ink-900/60 px-3 py-2 text-sm"
                >
                  <span className="text-parch-100">{c.name}</span>
                  <span className={(c.points ?? 0) < 0 ? 'text-crimson-400' : 'text-gold-300'}>{formatSigned(c.points ?? 0)}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <Modal
        open={Boolean(completing)}
        onClose={() => setCompleting(null)}
        title={completing ? `Complete stage for ${completing.name}` : ''}
        footer={
          <>
            <Button variant="ghost" onClick={() => setCompleting(null)}>
              Cancel
            </Button>
            <Button
              variant={awardOk && awardValue < 0 ? 'danger' : 'primary'}
              loading={busy === `done:${completing?.team_id}`}
              disabled={!awardOk}
              onClick={() => void complete()}
            >
              {!awardOk
                ? 'Award points & complete'
                : awardValue < 0
                  ? `Deduct ${Math.abs(awardValue)} & complete`
                  : awardValue === 0
                    ? 'Complete, no points'
                    : `Award ${formatSigned(awardValue)} & complete`}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FieldBlock
            label="Points to award"
            hint={`Suggested maximum for this stage: ${location.max_points}. To take points away, put a minus in front, for example −20.`}
          >
            <div className="flex gap-2">
              {/* a text box, not type=number: phone number pads often have no minus key, so the button flips the sign */}
              <Input
                type="text"
                inputMode="numeric"
                pattern="-?[0-9]*"
                autoComplete="off"
                aria-label="Points to award"
                aria-invalid={points.trim() !== '' && !awardOk}
                value={points}
                onChange={(e) => setPoints(e.target.value)}
                autoFocus
              />
              <Button
                variant="secondary"
                className="shrink-0"
                aria-label="Switch between adding and taking away points"
                onClick={() => {
                  const t = points.trim().replace(/[−–—‒]/g, '-')
                  setPoints(t.startsWith('-') ? t.slice(1) : `-${t.replace(/^\+/, '')}`)
                }}
              >
                +/−
              </Button>
            </div>
          </FieldBlock>
          {points.trim() !== '' && !awardOk && <Notice tone="error">{awardProblem}</Notice>}
          {awardOk && awardValue < 0 && (
            <Notice tone="warning">
              {completing?.name ?? 'The team'} will lose <strong>{pointsWord(-awardValue)}</strong> (−{Math.abs(awardValue)}) and the stage
              is still completed.
            </Notice>
          )}
          {awardOk && awardValue > 0 && (
            <p className="text-xs text-parch-300">
              {completing?.name ?? 'The team'} will receive <strong className="text-gold-300">{pointsWord(awardValue)}</strong> ({formatSigned(awardValue)}).
            </p>
          )}
          {deTasks.length > 0 && (
            <div className="space-y-2 rounded-md border border-crimson-500/40 bg-crimson-600/10 p-3">
              <div className="text-xs uppercase tracking-[0.18em] text-crimson-400">Death Eater task here</div>
              <ul className="space-y-1">
                {deTasks.map((t) => (
                  <li key={t.id} className="text-sm text-parch-100">
                    <span className="text-parch-50">{t.title}</span>
                    {t.description && <span className="text-parch-300"> · {t.description}</span>}
                  </li>
                ))}
              </ul>
              <p className="text-sm text-parch-50">
                Did {completing?.death_eater ? <strong>{completing.death_eater}</strong> : 'the Death Eater'} sabotage this team?
              </p>
              <div className="grid grid-cols-2 gap-2">
                {([true, false] as const).map((v) => (
                  <button
                    key={String(v)}
                    onClick={() => setSabotage(v)}
                    aria-pressed={sabotage === v}
                    className={`rounded-md border px-3 py-2.5 text-sm font-medium ${
                      sabotage === v
                        ? v
                          ? 'border-crimson-400 bg-crimson-500/30 text-parch-50'
                          : 'border-emerald-500 bg-emerald-500/20 text-parch-50'
                        : 'border-ink-600 bg-ink-900/60 text-parch-300 hover:border-gold-400/40'
                    }`}
                  >
                    {v ? 'Yes, sabotaged' : 'No'}
                  </button>
                ))}
              </div>
            </div>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <p className="text-xs text-parch-500">
            The team's portal will mark this location completed and unlock again for every member.
          </p>
        </div>
      </Modal>

      <SideMenu open={menuOpen} onClose={() => setMenuOpen(false)} title={state.volunteer.name} subtitle={`${location.cluster_name} · ${location.name}`}>
        <MenuItem
          icon={<MapIcon width={20} height={20} />}
          label="The Marauder's Map"
          hint="See where every team is walking"
          onClick={() => {
            setMenuOpen(false)
            setMapOpen(true)
          }}
        />
        <MenuItem
          icon={<SwapIcon width={20} height={20} />}
          label="Switch location"
          hint="Leave this location and pick another"
          onClick={() => {
            setMenuOpen(false)
            setConfirmSwitch(true)
          }}
        />
        <MenuDivider />
        <MenuItem
          danger
          label="Sign out"
          onClick={() => {
            setMenuOpen(false)
            onLogout()
          }}
        />
      </SideMenu>

      {mapOpen && (
        <MapOverlay
          fetchSnapshot={() => rpc<MapSnapshot>('volunteer_map', { p_token: token })}
          onClose={() => setMapOpen(false)}
        />
      )}

      <ConfirmModal
        open={confirmSwitch}
        title="Switch location?"
        body="You will leave this location and must enter the password of your new one."
        confirmLabel="Switch"
        onClose={() => setConfirmSwitch(false)}
        onConfirm={() => {
          setConfirmSwitch(false)
          void act('switch', () => rpc('volunteer_clear_location', { p_token: token }))
        }}
      />
    </div>
  )
}

/** The stage a served team is on: "Stage 2 of 4", its title and its description (fold it away when long). */
function ServingStage({ team }: { team: VolunteerTeamRow }) {
  const index = team.stage_index ?? 0
  const total = team.stage_total ?? 1
  return (
    <div className="space-y-2 rounded-lg border border-gold-400/30 bg-ink-900/60 p-3">
      <div className="flex items-center justify-between gap-2">
        <Badge tone="gold">
          Stage {index + 1} of {total}
        </Badge>
        <span className="flex items-center gap-1" aria-hidden="true">
          {Array.from({ length: total }, (_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full ${i < index ? 'w-3 bg-gold-400/60' : i === index ? 'w-5 bg-gold-300' : 'w-3 bg-ink-600'}`}
            />
          ))}
        </span>
      </div>
      <div className="font-display text-base text-parch-50">{team.stage_title || `Stage ${index + 1}`}</div>
      {team.stage_description ? (
        <details key={index} open className="group">
          <summary className="cursor-pointer text-xs uppercase tracking-[0.18em] text-parch-500 group-open:text-gold-300">
            Description
          </summary>
          <RichText html={team.stage_description} className="mt-2 text-sm text-parch-300" />
        </details>
      ) : (
        <p className="text-sm text-parch-500">No description for this stage.</p>
      )}
    </div>
  )
}

/** Where a team stands on a timed mission: not started, reading, on the mission, or out of time. */
function ServingClock({ team, now }: { team: VolunteerTeamRow; now: number }) {
  const clock = missionClockAt(
    { started_at: team.mission_started_at ?? null, reading_ends_at: team.reading_ends_at ?? null, mission_ends_at: team.mission_ends_at ?? null },
    now,
  )
  if (clock.phase === 'unstarted') return <Badge tone="grey">Not started</Badge>
  if (clock.phase === 'over') return <Badge tone="red">Time is up</Badge>
  const left = clock.secondsLeft ?? 0
  if (clock.phase === 'reading') {
    return (
      <Badge tone="blue">
        Reading · <span className="tabular-nums">{formatClock(left)}</span>
      </Badge>
    )
  }
  return (
    <Badge tone={left <= 60 ? 'red' : 'gold'}>
      Mission · <span className="tabular-nums">{formatClock(left)}</span>
    </Badge>
  )
}

function FreezeTag({ until, returnsTo, onExpire }: { until: string | null; returnsTo?: number; onExpire: () => void }) {
  const { label } = useCountdown(until, onExpire)
  return (
    <Badge tone="blue">
      frozen{until ? ` · ${label}` : ''}
      {returnsTo ? ` · returns to #${returnsTo}` : ''}
    </Badge>
  )
}

function TeamRow({
  team,
  index,
  busy,
  minutes,
  returnsTo,
  onExpire,
  canServe = false,
  onServe,
}: {
  team: VolunteerTeamRow
  index?: number
  busy: boolean
  minutes?: number
  /** a frozen queued team's real place, restored when the freeze ends */
  returnsTo?: number
  onExpire: () => void
  /** this team is at the front of the line, so the volunteer may serve it */
  canServe?: boolean
  /** absent for teams still on the way: they cannot be served until they have reached */
  onServe?: () => void
}) {
  return (
    <li
      className={`flex items-center gap-3 rounded-lg border px-3 py-3 ${
        team.priority && !team.frozen ? 'border-gold-400/60 bg-gold-400/5' : 'border-ink-600 bg-ink-850/90'
      }`}
    >
      {index !== undefined && (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-gold-400/40 font-display text-sm text-gold-300">
          {index}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-parch-50">{team.name}</div>
        <div className="flex flex-wrap gap-1.5 pt-0.5 text-xs text-parch-500">
          {minutes !== undefined && <span>~{minutes} min wait</span>}
          {team.status === 'heading' && <span>Not yet marked reached</span>}
          {team.priority && !team.frozen && <Badge tone="gold">skipped the queue · serve next</Badge>}
          {team.help_requested && <Badge tone="amber">asked admin for help</Badge>}
          {team.frozen && <FreezeTag until={team.freeze_until} returnsTo={returnsTo} onExpire={onExpire} />}
        </div>
      </div>
      {onServe && canServe && !team.frozen && (
        <Button size="sm" loading={busy} onClick={onServe}>
          Serve
        </Button>
      )}
      {onServe && !canServe && !team.frozen && <span className="shrink-0 text-xs text-parch-500">Waiting</span>}
    </li>
  )
}

export function useVolunteerState(token: string) {
  return useLive(async () => {
    const sentAt = Date.now()
    const state = await rpc<VolunteerState>('volunteer_state', { p_token: token })
    // timed missions count against the server's clock, not this phone's
    syncServerClock(state.server_now, sentAt)
    return state
  }, ['ops'])
}
