import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { MapSnapshot, MapTeam } from '../lib/types'
import { parseArea } from '../lib/mapConfig'
import { useLive } from '../lib/useLive'
import { CloseIcon } from './icons'
import { InkMap } from './InkMap'
import type { ProjectFn } from './InkMap'

const REFRESH_MS = 10_000
const STALE_S = 90
const TRAIL_LEN = 12
const MAX_PRINTS = 14
const INK = '#2a1a0b'
const INK_ME = '#5c1b10'

const OATH_MS = 2600
const DRAW_MS = 2400
const CLOSE_MS = 1700
/** reopening the map within a minute skips the ceremony */
let lastClosedAt = 0

interface LatLng {
  lat: number
  lng: number
}

function metres(a: LatLng, b: LatLng) {
  const dLat = (b.lat - a.lat) * 111_320
  const dLng = (b.lng - a.lng) * 111_320 * Math.cos((a.lat * Math.PI) / 180)
  return Math.hypot(dLat, dLng)
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/** A single boot print: sole and heel, pointing up. */
function Print({ h, ink }: { h: number; ink: string }) {
  return (
    <svg width={h * 0.5} height={h} viewBox="0 0 20 40" aria-hidden="true" fill={ink}>
      <path d="M10 1c4.6 0 8 4.2 8 10.2 0 5.2-2.2 8-2.6 12.2-.3 2.3-2.1 3.6-5.4 3.6s-5.1-1.3-5.4-3.6C4.200 19.200 2 16.400 2 11.200 2 5.200 5.400 1 10 1z" />
      <path d="M10 29c3.500 0 5.700 1.900 5.700 4.900 0 3.300-2.300 5.600-5.700 5.600s-5.700-2.300-5.700-5.600C4.300 30.900 6.500 29 10 29z" />
    </svg>
  )
}

/** The footsteps of one team: boot prints walking back along its recent path, name beside the newest. */
function Footsteps({
  team,
  path,
  project,
  zoom,
  ageS,
}: {
  team: MapTeam
  path: LatLng[]
  project: ProjectFn
  zoom: number
  ageS: number
}) {
  const ink = team.is_me ? INK_ME : INK
  const h = clamp(34 * 2 ** (zoom - 16), 26, 56)
  const spacing = h * 1.25
  const pts = path.map((p) => project(p.lat, p.lng))
  const head = project(team.lat, team.lng)
  if (pts.length === 0 || Math.hypot(pts[pts.length - 1].x - head.x, pts[pts.length - 1].y - head.y) > 1) pts.push(head)

  const heading = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI

  let lastHeading = 0
  for (let i = pts.length - 1; i > 0; i--) {
    if (Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) > 0.5) {
      lastHeading = heading(pts[i - 1], pts[i])
      break
    }
  }

  const prints: { x: number; y: number; angle: number }[] = [{ x: head.x, y: head.y, angle: lastHeading }]
  let need = spacing
  for (let s = pts.length - 1; s > 0 && prints.length < MAX_PRINTS; s--) {
    const a = pts[s]
    const b = pts[s - 1]
    const seg = Math.hypot(b.x - a.x, b.y - a.y)
    if (seg < 0.5) continue
    const angle = heading(b, a)
    let d = need
    while (d <= seg && prints.length < MAX_PRINTS) {
      prints.push({ x: a.x + ((b.x - a.x) * d) / seg, y: a.y + ((b.y - a.y) * d) / seg, angle })
      d += spacing
    }
    need = d - seg
  }

  const off = h * 0.3
  // a pale rim, then a coloured glow: warm gold for rivals, crimson for your own team
  const aura = team.is_me ? 'rgba(200,52,34,0.95)' : 'rgba(224,160,40,0.95)'
  const glow = `drop-shadow(0 0 1.5px #fbf0cc) drop-shadow(0 0 5px rgba(251,240,204,0.95)) drop-shadow(0 0 11px ${aura})`
  return (
    <div style={{ opacity: ageS > STALE_S ? 0.5 : 1 }}>
      {/* a clearing in the map's ink under every print, so the print reads against the streets */}
      {prints.map((p, i) => (
        <div
          key={`halo-${i}`}
          className="absolute rounded-full"
          style={{
            left: p.x,
            top: p.y,
            width: h * 1.9,
            height: h * 1.9,
            opacity: Math.max(0.25, 1 - i * 0.06),
            transform: 'translate(-50%, -50%)',
            background: 'radial-gradient(circle, rgba(244,230,190,0.92) 0%, rgba(244,230,190,0.7) 42%, rgba(244,230,190,0) 72%)',
          }}
        />
      ))}
      {/* a slow ring on the newest print marks where the team is now */}
      {ageS <= STALE_S && (
        <div
          className="animate-beacon pointer-events-none absolute rounded-full border-2"
          style={{ left: head.x, top: head.y, width: h * 1.5, height: h * 1.5, borderColor: aura, boxShadow: `0 0 10px ${aura}` }}
        />
      )}
      {prints.map((p, i) => {
        const rad = (p.angle * Math.PI) / 180
        const side = i % 2 === 0 ? -1 : 1
        const x = p.x + Math.cos(rad) * off * side
        const y = p.y + Math.sin(rad) * off * side
        return (
          <div
            key={i}
            className="absolute"
            style={{
              left: x,
              top: y,
              opacity: Math.max(0.12, 1 - i * 0.07),
              filter: glow,
              transform: `translate(-50%, -50%) rotate(${p.angle}deg) scaleX(${side})`,
            }}
          >
            <Print h={h * (i === 0 ? 1.08 : 1)} ink={ink} />
          </div>
        )
      })}
      <div
        className="ink-text absolute whitespace-nowrap leading-none"
        style={{
          zIndex: 5,
          left: head.x + h * 0.6,
          top: head.y - h * 1.05,
          fontSize: clamp(h * 0.78, 17, 27),
          color: ink,
          textShadow: '0 0 3px #eedeb2, 0 0 6px #eedeb2, 0 0 10px #eedeb2',
        }}
      >
        {team.name}
        {team.is_me && ' (you)'}
        {team.frozen && ' (frozen)'}
        {team.tracked && !team.frozen && ' (freeze pending)'}
      </div>
    </div>
  )
}

type Phase = 'oath' | 'drawing' | 'ready' | 'closing'

/**
 * The map: refreshes every 10 s while open (each refresh also tells phones to report their
 * position). It shows nothing but the footsteps of the teams on an ink-drawn, label-free map.
 */
export function MarauderMap({
  fetchSnapshot,
  onClose,
  fullscreen = false,
  snapshot,
  intro = true,
}: {
  fetchSnapshot: () => Promise<MapSnapshot>
  onClose?: () => void
  fullscreen?: boolean
  /** supply data directly instead of fetching (previews and tests) */
  snapshot?: MapSnapshot
  /** play the oath and ink-spreading ceremony on open */
  intro?: boolean
}) {
  const { data: fetched, error } = useLive(fetchSnapshot, [], { pollMs: REFRESH_MS, enabled: !snapshot })
  const data = snapshot ?? fetched
  const [trails, setTrails] = useState<Record<string, LatLng[]>>({})
  const frame = useRef<HTMLDivElement>(null)

  const skipIntro =
    !intro ||
    Date.now() - lastClosedAt < 60_000 ||
    (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [phase, setPhase] = useState<Phase>(skipIntro ? 'ready' : 'oath')
  const [reveal, setReveal] = useState(skipIntro ? 1 : 0)

  useEffect(() => {
    if (phase !== 'oath') return
    const t = setTimeout(() => setPhase('drawing'), OATH_MS)
    return () => clearTimeout(t)
  }, [phase])

  useEffect(() => {
    if (phase !== 'drawing') return
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min((now - start) / DRAW_MS, 1)
      setReveal(1 - (1 - t) ** 2)
      if (t < 1) raf = requestAnimationFrame(tick)
      else setPhase('ready')
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [phase])

  const skip = useCallback(() => {
    setReveal(1)
    setPhase((p) => (p === 'oath' || p === 'drawing' ? 'ready' : p))
  }, [])

  const close = useCallback(() => {
    if (!onClose) return
    setPhase('closing')
    setTimeout(() => {
      lastClosedAt = Date.now()
      onClose()
    }, CLOSE_MS)
  }, [onClose])

  useEffect(() => {
    if (!data) return
    setTrails((cur) => {
      const next = { ...cur }
      for (const t of data.teams) {
        const arr = next[t.key] ?? []
        const last = arr[arr.length - 1]
        if (!last || metres(last, t) > 3) next[t.key] = [...arr, { lat: t.lat, lng: t.lng }].slice(-TRAIL_LEN)
      }
      return next
    })
  }, [data])

  const serverNow = data ? new Date(data.server_time).getTime() : 0
  const live = data ? data.teams.filter((t) => (serverNow - new Date(t.updated_at).getTime()) / 1000 <= STALE_S).length : 0
  const showFootsteps = phase === 'ready' || phase === 'closing' || reveal > 0.55

  const decor: ReactNode = (
    <>
      <div className="parchment-folds absolute inset-0" />
      <div className="parchment-burn absolute inset-0" />
      <div className="absolute inset-3 border-2 border-[#2a1a0b]/70" />
      <div className="absolute inset-[18px] border border-[#2a1a0b]/55" />
    </>
  )

  return (
    <div
      ref={frame}
      className="parchment relative h-full min-h-0 w-full overflow-hidden"
      onClick={phase === 'oath' || phase === 'drawing' ? skip : undefined}
    >
      <div className="parchment-stains pointer-events-none absolute inset-0" />
      <div className="parchment-grain pointer-events-none absolute inset-0" />

      <InkMap
        className="absolute inset-0"
        reveal={phase === 'closing' ? 1 : reveal}
        decor={decor}
        area={parseArea(data?.area)}
        overlay={({ project, zoom }) => (
          <div
            className="absolute inset-0 transition-opacity duration-1000"
            style={{ opacity: phase === 'closing' ? 0 : showFootsteps ? 1 : 0 }}
          >
            {data?.teams.map((t) => (
              <Footsteps
                key={t.key}
                team={t}
                path={trails[t.key] ?? []}
                project={project}
                zoom={zoom}
                ageS={(serverNow - new Date(t.updated_at).getTime()) / 1000}
              />
            ))}
          </div>
        )}
      />

      {/* quiet controls, drawn in the same ink */}
      <div className="absolute left-7 top-5 z-30 max-w-[60%]">
        <p className="ink-text inline-block rounded-sm border border-[#2a1a0b]/50 bg-[#e6d3a3]/90 px-3 py-1 text-sm">
          {data ? `${live} of ${data.teams.length} walking · refreshed every 10 s` : 'Summoning footprints…'}
        </p>
        {error && !data && <p className="ink-text text-sm text-[#7a1f1f]">{error}</p>}
      </div>
      <div className="absolute right-7 top-5 z-30 flex gap-2">
        {fullscreen && (
          <button
            onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : frame.current?.requestFullscreen())}
            className="ink-text rounded-sm border border-[#2a1a0b]/60 bg-[#e6d3a3]/80 px-3 py-1 text-sm hover:bg-[#d4bd85]"
          >
            Full screen
          </button>
        )}
        {onClose && (
          <button
            onClick={close}
            aria-label="Close the map"
            title="Close the map"
            className="flex h-8 w-8 items-center justify-center rounded-sm border border-[#2a1a0b]/70 bg-[#e6d3a3]/90 text-[#2a1a0b] hover:bg-[#d4bd85]"
          >
            <CloseIcon width={18} height={18} strokeWidth={2.2} />
          </button>
        )}
      </div>

      {data && data.teams.length === 0 && phase === 'ready' && (
        <p className="ink-text pointer-events-none absolute inset-x-0 bottom-10 z-30 text-center text-xl">
          No footprints yet. They appear within moments of the map opening.
        </p>
      )}

      {/* the ceremony */}
      {(phase === 'oath' || phase === 'drawing') && (
        <div
          className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center px-10 text-center transition-opacity duration-700"
          style={{ opacity: phase === 'drawing' ? 0 : 1 }}
        >
          <p className="ink-text animate-ink-write max-w-xl text-3xl leading-snug sm:text-4xl">
            I solemnly swear that I am up to no good.
          </p>
        </div>
      )}
      {phase === 'closing' && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center px-10 text-center">
          <p className="ink-text animate-ink-fade max-w-xl text-4xl leading-snug">Mischief managed.</p>
        </div>
      )}
    </div>
  )
}
