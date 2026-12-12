import type { CSSProperties, ReactNode } from 'react'
import cues7 from './cues.json'
import cues8 from './cues8.json'
import { VESSEL_PATHS, VESSELS, ease, rng, seg } from '../story/helpers'

/** how many teams play: open /story?film=3&teams=8 for the eight-team telling (seven Anchors x eight Fragments = 56) */
export const TEAMS = new URLSearchParams(window.location.search).get('teams') === '8' ? 8 : 7
export const cues = TEAMS === 8 ? cues8 : cues7
export const FRAGMENTS = 7 * TEAMS
/** each team's colour: the seven house colours, then a rose for the eighth */
export const TEAM_COLORS = [...VESSELS.map((v) => v.color), '#ff7ad9']
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']
/** x (em from the centre) of team k's column, spaced to fit the stage */
export const teamX = (k: number, wide = 1) => (k - (TEAMS - 1) / 2) * (TEAMS === 8 ? 9.3 : 10.4) * wide

/** where each narrated line falls inside its scene (seconds from the scene's own 0:00), from the voice track */
export const at = (name: keyof typeof cues.lines) => cues.lines[name].at
export const dur = (name: keyof typeof cues.lines) => cues.lines[name].dur
/** the moment a word inside a line is spoken, in scene time: mk('everyteam', 'death') is when he says "Death" */
export const mk = (line: keyof typeof cues.lines, word: string) => cues.lines[line].at + ((cues.lines[line].marks as Record<string, number>)[word] ?? 0)
export const sceneSeconds = (n: number) => cues.scenes[n - 1].seconds

/** place something at (x, y) em from the centre of the 80 x 45 em stage */
export function At({ x = 0, y = 0, children, style }: { x?: number; y?: number; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="absolute" style={{ left: `calc(50% + ${x}em)`, top: `calc(50% + ${y}em)`, transform: 'translate(-50%, -50%)', whiteSpace: 'nowrap', ...style }}>
      {children}
    </div>
  )
}

/** the dark room every scene begins from: near black, a slow breath of blue, and drifting dust */
export function Room({ t, hum = 1, tint = '30,42,86', dust = 36, seed = 21, cy = 40 }: { t: number; hum?: number; tint?: string; dust?: number; seed?: number; cy?: number }) {
  const r = rng(seed)
  const specks = Array.from({ length: dust }, () => ({ x: r() * 100, y: r() * 100, s: 0.12 + r() * 0.2, ph: r() * 6, sp: 0.01 + r() * 0.02 }))
  const stops = [0.26, 0.2, 0.14, 0.09, 0.05, 0.022, 0.006, 0]
    .map((a, i) => `rgba(${tint},${a}) ${[0, 12, 24, 36, 48, 60, 72, 85][i]}%`)
    .join(', ')
  return (
    <>
      <div className="absolute inset-0" style={{ background: '#010208' }} />
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at 50% ${cy}%, ${stops})`, opacity: hum * (0.7 + 0.3 * Math.sin(t * 0.8)) }} />
      {specks.map((d, i) => (
        <span key={i} className="absolute rounded-full" style={{ background: '#ece2c8', left: `${d.x + Math.sin(t * 0.3 + d.ph) * 2}%`, top: `${(d.y + t * d.sp * 100) % 100}%`, width: `${d.s}em`, height: `${d.s}em`, opacity: (0.05 + 0.1 * Math.abs(Math.sin(t * 0.6 + d.ph))) * hum }} />
      ))}
    </>
  )
}

/** Voldemort's trace: low green fog that rolls along the ground. `amount` 0..1 */
export function Mist({ t, amount, height = 30, seed = 3 }: { t: number; amount: number; height?: number; seed?: number }) {
  if (amount <= 0.002) return null
  const r = rng(seed)
  const banks = Array.from({ length: 7 }, () => ({ x: r() * 120 - 20, w: 34 + r() * 30, h: 9 + r() * 9, sp: 0.5 + r() * 1.1, ph: r() * 6 }))
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden" style={{ height: `${height}em`, opacity: amount }}>
      {banks.map((b, i) => (
        <div
          key={i}
          className="absolute rounded-full"
          style={{
            left: `${((b.x + t * b.sp * 1.4) % 130) - 15}%`,
            bottom: `${-b.h * 0.35 + Math.sin(t * 0.5 + b.ph) * 1.2}em`,
            width: `${b.w}em`,
            height: `${b.h}em`,
            background: 'radial-gradient(closest-side, rgba(70,255,150,0.34), rgba(40,170,100,0.14) 55%, rgba(0,0,0,0) 100%)',
            filter: 'blur(1.4em)',
          }}
        />
      ))}
    </div>
  )
}

/** one of the seven Anchor emblems drawn as glowing line art */
export function Emblem({ i, size = 5, color, glow = 1, style }: { i: number; size?: number; color?: string; glow?: number; style?: CSSProperties }) {
  const c = color ?? VESSELS[i].color
  return (
    <svg viewBox="0 0 48 48" style={{ width: `${size}em`, height: `${size}em`, overflow: 'visible', filter: `drop-shadow(0 0 ${0.35 * glow}em ${c}) drop-shadow(0 0 ${0.9 * glow}em ${c})`, ...style }} aria-hidden="true">
      <path d={VESSEL_PATHS[i]} fill="none" stroke={c} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** a scene's way in and out: fade from black at the start, to black at the end */
export function Fades({ t, seconds, inFor = 1.2, outFor = 1.2, inFrom = 0 }: { t: number; seconds: number; inFor?: number; outFor?: number; inFrom?: number }) {
  const o = Math.max(1 - ease(seg(t, inFrom, inFrom + inFor)), ease(seg(t, seconds - outFor, seconds)))
  return <div className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: o }} />
}

/** the serif lettering used for titles and names */
export const goldText = (size: string, spacing = '0.4em'): CSSProperties => ({
  fontFamily: 'Cinzel, Georgia, serif',
  textTransform: 'uppercase',
  color: '#ece2c8',
  fontSize: size,
  letterSpacing: spacing,
  textShadow: '0 0 1em rgba(255,200,110,0.45)',
})
