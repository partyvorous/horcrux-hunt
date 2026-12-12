import { useEffect, useRef, useState } from 'react'
import { serverNowMs } from './serverClock'

/**
 * Seconds left until `until`, ticking once a second. Calls `onDone` once when it reaches zero.
 * `useServerTime` counts against the server's clock instead of this device's.
 */
export function useCountdown(until: string | null | undefined, onDone?: () => void, useServerTime = false) {
  const target = until ? new Date(until).getTime() : null
  const clock = useServerTime ? serverNowMs : Date.now
  const [now, setNow] = useState(() => clock())
  const fired = useRef<number | null>(null)
  const doneRef = useRef(onDone)

  useEffect(() => {
    doneRef.current = onDone
  })

  useEffect(() => {
    if (target === null) return
    setNow(clock())
    const id = setInterval(() => setNow(clock()), 1000)
    return () => clearInterval(id)
  }, [target, clock])

  const secondsLeft = target === null ? null : Math.max(Math.ceil((target - now) / 1000), 0)

  useEffect(() => {
    if (target !== null && secondsLeft === 0 && fired.current !== target) {
      fired.current = target
      doneRef.current?.()
    }
  }, [secondsLeft, target])

  return { secondsLeft, label: secondsLeft === null ? '' : formatClock(secondsLeft) }
}

export function formatClock(total: number) {
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

/** "90 s", "5 min", "1 min 30 s": a length of time in words. */
export function formatDuration(total: number): string {
  const m = Math.floor(total / 60)
  const s = total % 60
  if (m === 0) return `${s} s`
  return s === 0 ? `${m} min` : `${m} min ${s} s`
}

/** Where a timed mission stands: not started, reading, the mission itself, or out of time. */
export type MissionPhase = 'unstarted' | 'reading' | 'mission' | 'over'

export interface MissionClockInput {
  started_at: string | null
  reading_ends_at: string | null
  mission_ends_at: string | null
}

export interface MissionClock {
  phase: MissionPhase
  /** seconds left in the current phase (reading or mission); null when there is no countdown */
  secondsLeft: number | null
  /** length of the current phase in seconds, for a progress bar */
  phaseSeconds: number | null
}

/**
 * The phase of a timed mission and the seconds left in it, counted on the server's clock and
 * derived only from the deadlines, so reopening the page mid-countdown picks up exactly where it
 * was. The tick is a quarter second, so a phase changes within a fraction of a second of its deadline.
 * `onPhaseChange` is told when the phase moves on while the screen is open (never for the phase the
 * screen opened in), which is when the screen flashes and sounds.
 */
export function useMissionClock(
  m: MissionClockInput | null | undefined,
  enabled = true,
  onPhaseChange?: (from: MissionPhase, to: MissionPhase) => void,
): MissionClock {
  const [now, setNow] = useState(() => serverNowMs())
  const active = Boolean(enabled && m?.started_at)
  const startedAt = m?.started_at ?? null
  const readingEnds = m?.reading_ends_at ?? null
  const missionEnds = m?.mission_ends_at ?? null
  const phaseRef = useRef<MissionPhase>('unstarted')
  const changeRef = useRef(onPhaseChange)
  useEffect(() => {
    changeRef.current = onPhaseChange
  })

  useEffect(() => {
    if (!active) {
      phaseRef.current = 'unstarted'
      return
    }
    const input: MissionClockInput = { started_at: startedAt, reading_ends_at: readingEnds, mission_ends_at: missionEnds }
    const tick = () => {
      const t = serverNowMs()
      setNow(t)
      const next = missionClockAt(input, t).phase
      if (next !== phaseRef.current) {
        const from = phaseRef.current
        phaseRef.current = next
        changeRef.current?.(from, next)
      }
    }
    // the phase the screen opens in is not a change, except a mission that has only just begun
    const t0 = serverNowMs()
    const first = missionClockAt(input, t0).phase
    const fresh = startedAt !== null && t0 - Date.parse(startedAt) < 5000
    // a team that was reading and has just marked the mission as read (the deadlines moved while this
    // screen was open) goes from reading to the mission like a natural change: flash and sound
    if (phaseRef.current === 'reading' && first === 'mission') {
      phaseRef.current = 'reading'
    } else {
      phaseRef.current = fresh && first === 'mission' ? 'unstarted' : first
    }
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [active, startedAt, readingEnds, missionEnds])

  return missionClockAt(m, now, enabled)
}

/** The same derivation at a given moment, so several rows can share one tick (the volunteer's list). */
export function missionClockAt(m: MissionClockInput | null | undefined, nowMs: number, enabled = true): MissionClock {
  if (!enabled || !m?.started_at || !m.reading_ends_at || !m.mission_ends_at) {
    return { phase: 'unstarted', secondsLeft: null, phaseSeconds: null }
  }
  const started = Date.parse(m.started_at)
  const readEnd = Date.parse(m.reading_ends_at)
  const missionEnd = Date.parse(m.mission_ends_at)
  if (nowMs < readEnd) {
    return { phase: 'reading', secondsLeft: Math.ceil((readEnd - nowMs) / 1000), phaseSeconds: Math.round((readEnd - started) / 1000) }
  }
  if (nowMs < missionEnd) {
    return { phase: 'mission', secondsLeft: Math.ceil((missionEnd - nowMs) / 1000), phaseSeconds: Math.round((missionEnd - readEnd) / 1000) }
  }
  return { phase: 'over', secondsLeft: null, phaseSeconds: null }
}

/** A single ticking "now" on the server's clock, for lists of countdowns. Idle when `enabled` is false. */
export function useServerNow(enabled = true, everyMs = 1000): number {
  const [now, setNow] = useState(() => serverNowMs())
  useEffect(() => {
    if (!enabled) return
    const tick = () => setNow(serverNowMs())
    const first = setTimeout(tick, 0) // catch up at once when the list starts ticking
    const id = setInterval(tick, everyMs)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [enabled, everyMs])
  return now
}
