import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RichText } from '../../components/RichText'
import { Button, ParchmentPanel, cx } from '../../components/ui'
import { ClockIcon } from '../../components/icons'
import { playMood } from '../../lib/sound'
import type { ActiveAttempt } from '../../lib/types'
import { formatClock, formatDuration, useMissionClock } from '../../lib/useCountdown'
import type { MissionClock, MissionPhase } from '../../lib/useCountdown'

/** The length of the mission part of a running clock, from its own deadlines (a later edit never changes it). */
function missionLength(m: NonNullable<ActiveAttempt['mission']>): number {
  if (m.reading_ends_at && m.mission_ends_at) {
    return Math.max(Math.round((Date.parse(m.mission_ends_at) - Date.parse(m.reading_ends_at)) / 1000), 0)
  }
  return m.mission_seconds
}

/** The clock of a timed mission: reading, then the mission itself, then a quiet "time is up". */
export function MissionClockCard({ clock }: { clock: MissionClock }) {
  if (clock.phase === 'unstarted') return null

  if (clock.phase === 'over') {
    return (
      <div className="rounded-lg border border-crimson-500/50 bg-crimson-500/10 px-4 py-3 text-center">
        <div className="font-display text-xs uppercase tracking-[0.22em] text-crimson-400">Time is up</div>
        <p className="pt-1 text-sm text-parch-300">The volunteer will close this stage and award your points.</p>
      </div>
    )
  }

  const reading = clock.phase === 'reading'
  const left = clock.secondsLeft ?? 0
  const urgent = !reading && left <= 60
  const share = clock.phaseSeconds ? Math.min(Math.max(left / clock.phaseSeconds, 0), 1) : 0
  return (
    <div
      className={cx(
        'space-y-2 rounded-lg border px-4 py-3 text-center',
        reading ? 'border-slate-blue/50 bg-slate-blue/10' : urgent ? 'border-crimson-500/60 bg-crimson-500/10' : 'border-gold-400/50 bg-gold-400/5',
      )}
      role="timer"
      aria-label={reading ? 'Reading time left' : 'Mission time left'}
    >
      <div
        className={cx(
          'flex items-center justify-center gap-1.5 text-[11px] uppercase tracking-[0.22em]',
          reading ? 'text-slate-blue' : urgent ? 'text-crimson-400' : 'text-gold-300',
        )}
      >
        <ClockIcon width={13} height={13} /> {reading ? 'Read your mission' : 'Mission time'}
      </div>
      <div
        className={cx(
          'font-display text-5xl leading-none tabular-nums',
          reading ? 'text-parch-50' : urgent ? 'animate-clock-urgent text-crimson-400' : 'text-gold-300',
        )}
      >
        {formatClock(left)}
      </div>
      <div className="mx-auto h-1 w-full max-w-xs overflow-hidden rounded-full bg-ink-700">
        <div
          className={cx('h-full rounded-full transition-[width] duration-300', reading ? 'bg-slate-blue' : urgent ? 'bg-crimson-400' : 'bg-gold-400')}
          style={{ width: `${share * 100}%` }}
        />
      </div>
      <p className="text-xs text-parch-500">
        {reading ? 'Your mission time starts when this reaches zero.' : 'The volunteer closes the stage when you are done.'}
      </p>
    </div>
  )
}

/** The screen flares and says the mission time has begun. Tap to dismiss; it also fades by itself. */
function MissionStartFlash({ seconds, onClose }: { seconds: number; onClose: () => void }) {
  return createPortal(
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center px-6"
      role="alert"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-ink-950/90" />
      <div
        className="animate-mission-flash pointer-events-none absolute inset-0"
        style={{ background: 'radial-gradient(circle at 50% 45%, #fff3c4 0%, #e8c26a 35%, rgba(201,162,75,0.35) 75%)' }}
      />
      <div className="animate-mission-pop relative max-w-sm space-y-3 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border-2 border-gold-300 text-gold-300 shadow-[0_0_40px_rgba(220,192,120,0.7)]">
          <ClockIcon width={30} height={30} />
        </div>
        <h2 className="gold-text font-display text-3xl font-bold uppercase leading-tight tracking-[0.08em]">
          Your mission time starts now
        </h2>
        <p className="font-serif text-xl italic text-parch-50">{formatDuration(seconds)} on the clock. Good luck.</p>
        <p className="text-[11px] uppercase tracking-[0.22em] text-parch-500">Tap to continue</p>
      </div>
    </div>,
    document.body,
  )
}

/**
 * What a team sees while it is being served: the reveal button, then the mission. A timed mission also
 * shows its clock (read first, then do it) with a flash and a sound when the mission time starts, and
 * a plain "Time is up" when it runs out. An untimed mission is exactly the reveal-and-read it always was.
 */
export function ServingPanel({
  active,
  revealedLocal,
  revealing,
  onReveal,
}: {
  active: ActiveAttempt
  /** untimed missions: this device has revealed the mission */
  revealedLocal: boolean
  revealing: boolean
  onReveal: () => void
}) {
  const mission = active.mission
  const timed = Boolean(mission?.timed)
  const [flash, setFlash] = useState(false)
  const flashTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => clearTimeout(flashTimer.current), [])

  const clock = useMissionClock(mission, timed, (from: MissionPhase, to: MissionPhase) => {
    if (to === 'mission') {
      setFlash(true)
      playMood('warning', 3)
      clearTimeout(flashTimer.current)
      flashTimer.current = setTimeout(() => setFlash(false), 4200)
    } else if (from === 'mission' && to === 'over') {
      setFlash(false)
      playMood('info', 2)
    }
  })

  if (!mission) return null
  const revealed = timed ? Boolean(mission.started_at) : revealedLocal

  if (!revealed) {
    return (
      <div className="space-y-4 text-center">
        <p className="font-serif text-xl text-parch-50">The volunteer is ready for your team.</p>
        <p className="text-sm text-parch-300">
          Everyone on the team sees this. Reveal the challenge when you are all prepared.
        </p>
        {timed && (
          <p className="rounded-md border border-slate-blue/40 bg-slate-blue/10 px-3 py-2 text-sm text-parch-100">
            This mission is timed.{' '}
            {mission.reading_seconds > 0 ? (
              <>
                You get <strong className="text-parch-50">{formatDuration(mission.reading_seconds)}</strong> to read it, then{' '}
                <strong className="text-parch-50">{formatDuration(mission.mission_seconds)}</strong> to complete it.
              </>
            ) : (
              <>
                You get <strong className="text-parch-50">{formatDuration(mission.mission_seconds)}</strong> to complete it.
              </>
            )}{' '}
            The clock starts the moment you reveal it.
          </p>
        )}
        <Button size="lg" className="w-full" loading={revealing} onClick={onReveal}>
          Reveal Challenge
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {timed && <MissionClockCard clock={clock} />}
      <h3 className="font-display text-xl text-gold-300">{mission.title}</h3>
      <ParchmentPanel className="px-5 py-5">
        <RichText html={mission.details ?? ''} className="ink-text text-[1.3rem] leading-snug" />
      </ParchmentPanel>
      <div className="rule" />
      <p className="text-xs text-parch-500">
        Complete the challenge. The volunteer will close this stage and award your points.
      </p>
      {flash && <MissionStartFlash seconds={missionLength(mission)} onClose={() => setFlash(false)} />}
    </div>
  )
}
