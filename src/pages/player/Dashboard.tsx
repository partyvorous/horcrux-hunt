import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BoltIcon, FlameIcon, MapIcon, WhatsAppIcon } from '../../components/icons'
import { NotificationCenter } from '../../components/NotificationCenter'
import { SnapeCurtain } from '../../components/SnapeCurtain'
import { MapOverlay } from '../../components/MapOverlay'
import {
  Badge,
  Brand,
  Button,
  Card,
  ConfirmModal,
  FullScreenMessage,
  Modal,
  Notice,
  ParchmentPanel,
  SectionTitle,
  SoundBanner,
  Spinner,
  ToastStack,
  cx,
} from '../../components/ui'
import { getPosition, locationPermission } from '../../lib/geo'
import { errorMessage, rpc } from '../../lib/supabase'
import type { MapSnapshot, PlayerHint, PlayerLocation, PlayerState, ReachResult, StandingResult } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { useLive } from '../../lib/useLive'
import { useLocationDuties } from '../../lib/useLocationDuties'
import { useMapReporter } from '../../lib/useMapReporter'
import { useTrackingPing } from '../../lib/useTrackingPing'
import { useWakeLock } from '../../lib/useWakeLock'
import { useNotificationFeed } from '../../lib/useNotificationFeed'
import { isSessionExpired } from '../../lib/session'
import { openGroupWithDraft } from '../../lib/whatsapp'
import { ClueCard } from './ClueCard'
import { FreezeFlow } from './FreezeFlow'
import { FrozenPortal } from './FreezeParts'
import { PowersPanel } from './PowersPanel'
import { SnatchFlow } from './SnatchFlow'
import { StandingModal } from './StandingFlow'
import { HoldPortal, TrackingNotices } from './TrackingParts'

interface ConfirmState {
  title: string
  body: ReactNode
  confirmLabel: string
  danger?: boolean
  run: () => Promise<void>
}

export function PlayerDashboard({ token, onLogout }: { token: string; onLogout: () => void }) {
  const [teamId, setTeamId] = useState<string | null>(null)
  const topics = ['global', ...(teamId ? [`team:${teamId}`] : [])]
  // while frozen, check often so the screen clears soon after the freeze is lifted
  const [frozenPoll, setFrozenPoll] = useState(false)
  const { data, error: loadError, refresh } = useLive(
    () => rpc<PlayerState>('player_state', { p_token: token }),
    topics,
    { pollMs: frozenPoll ? 4000 : 20000 },
  )
  const isFrozenNow = data?.team.frozen ?? false
  useEffect(() => {
    setFrozenPoll(isFrozenNow)
  }, [isFrozenNow])
  const { busy, error, setError, run } = useAction()
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [hintTarget, setHintTarget] = useState<{ loc: PlayerLocation; hint: PlayerHint } | null>(null)
  const [snatchOpen, setSnatchOpen] = useState(false)
  const [standing, setStanding] = useState<StandingResult | null>(null)
  const [revealedMission, setRevealedMission] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [reachNote, setReachNote] = useState<string | null>(null)
  const [mapOpen, setMapOpen] = useState(false)
  const [freezeOpen, setFreezeOpen] = useState(false)
  const [needsLocation, setNeedsLocation] = useState(false)
  const [powersOpen, setPowersOpen] = useState(false)
  const [openClue, setOpenClue] = useState<string | null>(null)

  useEffect(() => {
    if (data?.team.id) setTeamId(data.team.id)
  }, [data?.team.id])

  // tapping "Going to this location now" brings the "We have reached" card into view
  const headingRef = useRef<HTMLDivElement>(null)
  const prevStatus = useRef<string | undefined>(undefined)
  const statusNow = data?.active?.status
  useEffect(() => {
    if (statusNow === 'heading' && prevStatus.current !== 'heading') {
      // wait a frame so the card has been drawn and the clue list has collapsed
      requestAnimationFrame(() => headingRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
    }
    prevStatus.current = statusNow
  }, [statusNow])

  useEffect(() => {
    if (isSessionExpired(loadError ?? undefined)) onLogout()
  }, [loadError, onLogout])

  const { toasts, dismiss } = useNotificationFeed(data?.notifications, {
    storageKey: `hunt.notified.${data?.member.id ?? 'anon'}`,
  })
  useLocationDuties(token, data)
  useMapReporter(token, Boolean(data) && (data?.tracking?.enabled ?? true))
  useTrackingPing(token, data?.tracking)
  useWakeLock(Boolean(data))

  useEffect(() => {
    void locationPermission().then((p) => setNeedsLocation(p === 'prompt'))
  }, [])

  // an open arrival check expires on its own; re-read the state once it has
  const reachExpiry = data?.reach?.status === 'pending' ? data.reach.expires_at : null
  useEffect(() => {
    if (!reachExpiry) return
    const wait = Math.max(new Date(reachExpiry).getTime() - Date.now(), 0) + 1500
    const id = setTimeout(() => void refresh(), wait)
    return () => clearTimeout(id)
  }, [reachExpiry, refresh])

  if (!data) {
    if (loadError && !isSessionExpired(loadError)) {
      return (
        <FullScreenMessage title="The connection wavered">
          <p>{loadError}</p>
          <div className="mt-4 flex justify-center gap-2">
            <Button onClick={() => void refresh()}>Try again</Button>
            <Button variant="ghost" onClick={onLogout}>
              Sign out
            </Button>
          </div>
        </FullScreenMessage>
      )
    }
    return (
      <div className="flex min-h-screen items-center justify-center text-gold-300">
        <Spinner size={30} />
      </div>
    )
  }

  if (!data.event.is_active) {
    return (
      <FullScreenMessage title="This hunt has ended">
        <Button variant="secondary" onClick={onLogout}>
          Sign out
        </Button>
      </FullScreenMessage>
    )
  }

  const { team, event, cluster, locations, active, powers, standing: standingInfo } = data
  const usablePowers = powers.filter((p) => p.uses_left > 0).length
  const startDisabled = Boolean(active) || team.frozen
  const freeHints = powers.find((p) => p.key === 'free_hint')
  const hintCostOf = (n: number) => event.settings.hint_costs[Math.min(Math.max(n, 1), 4) - 1] ?? 0

  async function act<T>(key: string, fn: () => Promise<T>) {
    const result = await run(key, fn)
    await refresh()
    return result
  }

  function askGo(loc: PlayerLocation) {
    setConfirm({
      title: `Head to ${loc.label}?`,
      body: (
        <>
          The volunteer will be alerted that your team is on the way. You can only pursue one location at a time.
          {loc.overloaded && (
            <div className="mt-3">
              <Notice tone="warning">
                The volunteer at this location has warned of an overload. Expect a long wait. You may still attempt it.
              </Notice>
            </div>
          )}
        </>
      ),
      confirmLabel: 'We are going',
      run: async () => {
        await act(`go:${loc.id}`, () => rpc('player_start_heading', { p_token: token, p_location: loc.id }))
      },
    })
  }

  function askEarly(loc: PlayerLocation) {
    setConfirm({
      title: `Use Early Unlock on ${loc.label}?`,
      body: 'This unseals this clue immediately and spends one use of the power for your whole team.',
      confirmLabel: 'Unseal it',
      run: async () => {
        await act(`early:${loc.id}`, () => rpc('player_use_early_unlock', { p_token: token, p_location: loc.id }))
      },
    })
  }

  function askSkip(loc: PlayerLocation) {
    const cost = loc.skip_count * event.settings.skip_penalty
    setConfirm({
      title: `Skip ${loc.skip_count} earlier ${loc.skip_count === 1 ? 'clue' : 'clues'}?`,
      danger: true,
      body: (
        <>
          Every unfinished clue before {loc.label} will be skipped. This costs{' '}
          <strong className="text-gold-300">{cost} points</strong> ({event.settings.skip_penalty} each) and skipped
          clues can <strong>never</strong> be attempted again.
        </>
      ),
      confirmLabel: `Skip and lose ${cost} pts`,
      run: async () => {
        await act(`skip:${loc.id}`, () => rpc('player_skip_unlock', { p_token: token, p_location: loc.id }))
      },
    })
  }

  function askSkipQueue() {
    setConfirm({
      title: 'Skip the queue?',
      body: 'You jump to the front and are served right after the team currently being served. This power can only be used once.',
      confirmLabel: 'Skip the queue',
      run: async () => {
        await act('skipq', () => rpc('player_use_skip_queue', { p_token: token }))
      },
    })
  }

  function askStanding() {
    setConfirm({
      title: 'Reveal your standing?',
      body: `You will see your own team's place among all teams, not anyone else's score. Your team may do this ${standingInfo.max} times, and only during Cluster ${event.settings.standing_cluster_position}. You have ${standingInfo.max - standingInfo.used} left.`,
      confirmLabel: 'Reveal',
      run: async () => {
        const result = await act('standing', () => rpc<StandingResult>('player_reveal_standing', { p_token: token }))
        if (result) setStanding(result)
      },
    })
  }

  async function revealHint(usePower: boolean) {
    if (!hintTarget) return
    const { hint } = hintTarget
    setHintTarget(null)
    await act(`hint:${hint.id}`, () =>
      rpc('player_reveal_hint', { p_token: token, p_hint: hint.id, p_use_power: usePower }),
    )
  }

  async function confirmRun() {
    if (!confirm) return
    setConfirmBusy(true)
    try {
      await confirm.run()
    } finally {
      setConfirmBusy(false)
      setConfirm(null)
    }
  }

  async function askHelp() {
    if (!active) return
    const res = await act('help', () => rpc('player_request_help', { p_token: token }))
    if (res === undefined) return // the action failed; its error is already on screen
    if (team.whatsapp_url) {
      const draft = `Our team ${team.name} reached ${active.label}, but the system is marking us not reached. Here is the photo proof of the team.`
      const copied = await openGroupWithDraft(team.whatsapp_url, draft)
      setInfo(
        copied
          ? 'Message copied. Paste it in your team WhatsApp group and attach your photo proof. The control room has been alerted.'
          : 'The control room has been alerted. Mention your team and the clue in the WhatsApp group and attach your photo proof.',
      )
    } else {
      setInfo('The control room has been alerted and will confirm your arrival shortly.')
    }
  }

  async function reach() {
    if (!active) return
    setReachNote(null)
    setError(null)
    if (!active.verify) {
      await act('reached', () => rpc('player_mark_reached', { p_token: token }))
      return
    }
    let fix: Awaited<ReturnType<typeof getPosition>> | null = null
    let geoProblem: string | null = null
    try {
      fix = await getPosition()
    } catch (e) {
      geoProblem = errorMessage(e)
    }
    const res = await act('reached', () =>
      rpc<ReachResult>('player_request_reach', {
        p_token: token,
        p_lat: fix?.lat ?? null,
        p_lng: fix?.lng ?? null,
        p_accuracy: fix?.accuracy ?? null,
      }),
    )
    if (!res || res.status === 'passed') return
    if (res.status === 'failed' && res.distance_m != null) {
      setReachNote(`You appear to be about ${res.distance_m} m from the location (it must be within ${res.radius_m} m).`)
    } else if (geoProblem) {
      setReachNote(`${geoProblem} A teammate with location enabled can still confirm for the team.`)
    } else {
      setReachNote('Confirming your arrival with your team’s devices…')
    }
  }

  const reachPending = data.reach?.status === 'pending' && data.reach.location_id === active?.location_id
  const reachFailed = data.reach?.status === 'failed' && data.reach.location_id === active?.location_id
  const isFrozen = team.frozen
  const serving = active?.status === 'serving'
  const waiting = active?.status === 'reached'

  return (
    <div className="mx-auto min-h-screen max-w-xl pb-24">
      <SoundBanner />
      <ToastStack toasts={toasts} onDismiss={dismiss} />

      <header className="sticky top-0 z-30 border-b border-gold-400/15 bg-ink-950/90 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Brand align="left" small />
          <div className="flex items-center gap-2">
            {team.whatsapp_url && (
              <a
                href={team.whatsapp_url}
                target="_blank"
                rel="noreferrer"
                aria-label="Open team WhatsApp group"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10"
              >
                <WhatsAppIcon width={18} height={18} />
              </a>
            )}
            <NotificationCenter items={data.notifications} storageKey={`hunt.read.${data.member.id}`} />
            <Button variant="secondary" size="sm" onClick={() => setMapOpen(true)}>
              <MapIcon width={15} height={15} /> Map
            </Button>
            <Button variant="ghost" size="sm" onClick={onLogout}>
              Sign out
            </Button>
          </div>
        </div>
        <div className="flex items-center justify-between border-t border-gold-400/10 px-4 py-2.5">
          <div className="min-w-0">
            <div className="truncate font-display text-sm uppercase tracking-[0.14em] text-parch-50">{team.name}</div>
            <div className="truncate text-xs text-parch-500">
              {data.member.name} · Founder {team.founder_name || 'not set'}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <SnapeCurtain peeking={Boolean(data.tracking?.enabled && data.tracking.checking)} />
            <div className="text-right">
              <div className="font-display text-2xl leading-none text-gold-300">{team.points}</div>
              <div className="text-[10px] uppercase tracking-[0.2em] text-parch-500">points</div>
            </div>
          </div>
        </div>
      </header>

      <main className="space-y-5 px-4 pt-5">
        {needsLocation && (
          <Card className="flex items-center justify-between gap-3 p-3">
            <p className="text-xs text-parch-300">
              Allow location so your arrival can be checked and your team appears on the Marauder&rsquo;s Map. It is only
              read while the map is open or during an arrival check.
            </p>
            <Button
              size="sm"
              onClick={() =>
                void getPosition(8000)
                  .catch(() => undefined)
                  .then(() => locationPermission())
                  .then((p) => setNeedsLocation(p === 'prompt'))
              }
            >
              Allow
            </Button>
          </Card>
        )}
        {data.tracking && <TrackingNotices token={token} memberId={data.member.id} tracking={data.tracking} onChanged={refresh} />}
        {loadError && !isSessionExpired(loadError) && (
          <Notice tone="warning">Connection trouble: what you see may be out of date. Retrying…</Notice>
        )}
        {error && (
          <div onClick={() => setError(null)}>
            <Notice tone="error">{error}</Notice>
          </div>
        )}
        {info && (
          <div onClick={() => setInfo(null)}>
            <Notice tone="success">{info}</Notice>
          </div>
        )}

        {active?.status === 'heading' && (
          <div ref={headingRef} className="scroll-mt-40">
          <Card className="space-y-3 border-gold-400/50 p-4">
            <div className="flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="text-[10px] uppercase tracking-[0.22em] text-parch-500">On the road</div>
                <div className="font-display text-lg text-gold-300">Heading to {active.label}</div>
              </div>
              <span className="animate-pulse-ring h-3 w-3 rounded-full bg-gold-400" />
            </div>
            {active.overloaded && (
              <Notice tone="warning">
                Volunteer warning: this location is overloaded. It may take a long time to complete the stage. This is
                only a warning.
              </Notice>
            )}
            <p className="text-sm text-parch-300">
              Tap below once your team is at the location.
              {active.verify && ' Your phone’s location is checked, so keep location access on.'}
            </p>
            {reachPending && (
              <Notice tone="info">{reachNote ?? 'Confirming your arrival with your team’s devices…'}</Notice>
            )}
            {!reachPending && reachNote && <Notice tone="warning">{reachNote}</Notice>}
            {reachFailed && !reachNote && (
              <Notice tone="warning">
                The system could not confirm your arrival. If you are at the location, take help from admin below.
              </Notice>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                className="flex-1"
                loading={busy === 'reached'}
                disabled={isFrozen}
                onClick={() => void reach()}
              >
                We have reached
              </Button>
              <Button
                variant="ghost"
                disabled={isFrozen}
                onClick={() =>
                  setConfirm({
                    title: 'Cancel this trip?',
                    body: 'The volunteer will be told you are no longer coming.',
                    confirmLabel: 'Cancel trip',
                    run: async () => {
                      await act('leave', () => rpc('player_leave', { p_token: token }))
                    },
                  })
                }
              >
                Cancel trip
              </Button>
            </div>
            <button
              onClick={() => void askHelp()}
              className={cx(
                'flex w-full items-center justify-center gap-2 text-xs underline underline-offset-4',
                reachFailed ? 'font-medium text-gold-300' : 'text-parch-500 hover:text-parch-300',
              )}
            >
              <WhatsAppIcon width={14} height={14} /> Reached but not recognised? Take help from admin
            </button>
            {active.help_requested && <Badge tone="blue">Help requested. The control room is on it.</Badge>}
          </Card>
          </div>
        )}

        {/* Clues */}
        {!cluster ? (
          <Card className="space-y-2 p-8 text-center">
            <h2 className="font-display text-lg text-parch-50">The hunt has not yet begun</h2>
            <p className="font-serif text-lg italic text-parch-300">
              Hold your wands. The first cluster will open when the control room says so.
            </p>
          </Card>
        ) : (
          <>
            <SectionTitle aside={<span className="text-xs text-parch-500">{cluster.name}</span>}>
              Active Clues
            </SectionTitle>
            <div className="space-y-2.5">
              {locations.map((loc) => (
                <ClueCard
                  key={loc.id}
                  loc={loc}
                  open={openClue === loc.id}
                  onToggle={() => setOpenClue((cur) => (cur === loc.id ? null : loc.id))}
                  powers={powers}
                  settings={event.settings}
                  startDisabled={startDisabled}
                  busy={busy}
                  onGo={askGo}
                  onHint={(l, h) => setHintTarget({ loc: l, hint: h })}
                  onEarlyUnlock={askEarly}
                  onSkipUnlock={askSkip}
                />
              ))}
            </div>
          </>
        )}
      </main>

      {/* hint reveal */}
      <Modal
        top
        open={Boolean(hintTarget)}
        onClose={() => setHintTarget(null)}
        title={hintTarget ? `Reveal Hint ${hintTarget.hint.number}?` : ''}
        footer={
          hintTarget && (
            <>
              <Button variant="ghost" onClick={() => setHintTarget(null)}>
                Cancel
              </Button>
              {freeHints && freeHints.uses_left > 0 && hintTarget.hint.number <= 2 && (
                <Button variant="secondary" onClick={() => void revealHint(true)}>
                  <FlameIcon width={16} height={16} /> Use my power · free ({freeHints.uses_left} left)
                </Button>
              )}
              <Button onClick={() => void revealHint(false)}>Reveal · −{hintTarget.hint.cost} pts</Button>
            </>
          )
        }
      >
        {hintTarget && (
          <div className="space-y-3 text-sm text-parch-100">
            <p>
              Revealing this hint will deduct <strong className="text-gold-300">{hintCostOf(hintTarget.hint.number)} points</strong>{' '}
              from your team. The hint is then visible to every member.
            </p>
            {freeHints && freeHints.uses_left > 0 && hintTarget.hint.number <= 2 && (
              <Notice tone="info">
                Your team holds the Free Hints power. Using it costs nothing and applies to the whole team.
              </Notice>
            )}
          </div>
        )}
      </Modal>

      {!mapOpen && team.active !== false && (
        <button
          onClick={() => setPowersOpen(true)}
          className="fixed bottom-5 right-4 z-[56] flex items-center gap-2 rounded-full bg-gradient-to-b from-gold-300 to-gold-500 px-5 py-3 text-sm font-semibold text-ink-950 shadow-[0_0_28px_rgba(201,162,75,0.5)] hover:brightness-110"
        >
          <BoltIcon width={17} height={17} /> Powers
          {usablePowers > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-ink-950 px-1.5 text-[11px] text-gold-300">
              {usablePowers}
            </span>
          )}
        </button>
      )}
      {powersOpen && (
        <PowersPanel
          data={data}
          busy={busy}
          error={error}
          info={info}
          onClose={() => setPowersOpen(false)}
          onUnseal={(id) => {
            const l = locations.find((x) => x.id === id)
            if (l) askEarly(l)
          }}
          onSkipQueue={askSkipQueue}
          onFreeze={() => setFreezeOpen(true)}
          onSnatch={() => setSnatchOpen(true)}
          onStanding={askStanding}
          onTrackOnMap={() => {
            setPowersOpen(false)
            setMapOpen(true)
          }}
          onFreezeDone={() => void refresh()}
        />
      )}
      {snatchOpen && (
        <SnatchFlow
          token={token}
          onClose={() => {
            setSnatchOpen(false)
            void refresh()
          }}
        />
      )}
      {standing && <StandingModal result={standing} onClose={() => setStanding(null)} />}
      {freezeOpen && (
        <FreezeFlow
          token={token}
          onClose={() => {
            setFreezeOpen(false)
            void refresh()
          }}
        />
      )}
      {mapOpen && (
        <MapOverlay
          fetchSnapshot={() => rpc<MapSnapshot>('player_map', { p_token: token })}
          onClose={() => setMapOpen(false)}
        />
      )}

      {/* ---- blocking portals, highest priority first ---- */}
      <FrozenPortal open={isFrozen} until={team.freeze_until} onDone={() => void refresh()} />

      <Modal open={!isFrozen && serving} blocking reserveBottom title={active ? `Served at ${active.label}` : undefined}>
        {active?.mission && revealedMission === active.location_id ? (
          <div className="space-y-3">
            <h3 className="font-display text-xl text-gold-300">{active.mission.title}</h3>
            <ParchmentPanel className="px-5 py-5">
              <p className="ink-text whitespace-pre-line text-[1.3rem] leading-snug">{active.mission.details}</p>
            </ParchmentPanel>
            <div className="rule" />
            <p className="text-xs text-parch-500">
              Complete the challenge. The volunteer will close this stage and award your points.
            </p>
          </div>
        ) : (
          <div className="space-y-4 text-center">
            <p className="font-serif text-xl text-parch-50">The volunteer is ready for your team.</p>
            <p className="text-sm text-parch-300">
              Everyone on the team sees this. Reveal the challenge when you are all prepared.
            </p>
            <Button size="lg" className="w-full" onClick={() => active && setRevealedMission(active.location_id)}>
              Reveal Challenge
            </Button>
          </div>
        )}
      </Modal>

      <Modal open={!isFrozen && waiting} blocking reserveBottom title={active ? `Queue · ${active.label}` : undefined}>
        {active && (
          <div className="space-y-4 text-center">
            <div className="flex justify-center text-gold-300">
              <Spinner size={38} />
            </div>
            <p className="font-serif text-2xl text-parch-50">Waiting for your turn</p>
            <div className="flex justify-center gap-8">
              <div>
                <div className="font-display text-3xl text-gold-300">{active.queue_rank}</div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-parch-500">your place</div>
              </div>
              <div>
                <div className="font-display text-3xl text-gold-300">{active.ahead}</div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-parch-500">ahead of you</div>
              </div>
              <div>
                <div className="font-display text-3xl text-gold-300">
                  {active.ahead === 0 ? 'Soon' : `~${active.eta_minutes}`}
                </div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-parch-500">
                  {active.ahead === 0 ? 'volunteer' : 'minutes'}
                </div>
              </div>
            </div>
            {active.overloaded && (
              <Notice tone="warning">The volunteer reports heavy traffic at this location.</Notice>
            )}
            {active.priority && <Notice tone="success">You skipped the queue. You are served right after the current team.</Notice>}
            {powers.some((p) => p.key === 'skip_queue' && p.uses_left > 0) && !active.priority && active.queue_rank > 1 && (
              <p className="text-xs text-gold-300/80">Your team holds Skip the Queue. Open Powers to use it.</p>
            )}
            <Button
              variant="ghost"
              className="w-full"
              onClick={() =>
                setConfirm({
                  title: 'Leave the queue?',
                  danger: true,
                  body: 'Leaving would pop your team out of the queue. You would lose your place.',
                  confirmLabel: 'Leave queue',
                  run: async () => {
                    await act('leave', () => rpc('player_leave', { p_token: token }))
                  },
                })
              }
            >
              Leave queue
            </Button>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        body={confirm?.body}
        confirmLabel={confirm?.confirmLabel}
        danger={confirm?.danger}
        busy={confirmBusy}
        onConfirm={() => void confirmRun()}
        onClose={() => setConfirm(null)}
      />

      {/* a team on hold sees nothing else */}
      <HoldPortal open={team.active === false} reason={team.inactive_reason} />
    </div>
  )
}

