import type { CSSProperties } from 'react'
import { rng } from './helpers'

/**
 * Hand-drawn characters for the story. Each one is an SVG that moves as a function of time t (seconds),
 * so it animates live and renders identically frame by frame.
 */
/** one swing in 4 seconds; every motion below is a whole number of these, so a 4-second clip loops cleanly */
const W = Math.PI / 2
const sway = (t: number, k = 1, amp = 1, phase = 0) => Math.sin(t * W * k + phase) * amp

/** one of the seven Wardens: a hooded figure with a lit wand, in the colour of their house */
export function Warden({ color, t = 0, seed = 0, style }: { color: string; t?: number; seed?: number; style?: CSSProperties }) {
  const ph = seed * 1.7
  const bob = sway(t, 1, 1.4, ph)
  const hem = sway(t, 1, 1.6, ph + 1)
  const pulse = 0.6 + 0.4 * Math.sin(t * W * 2 + ph)
  const blink = ((t + seed * 0.5) % 4) > 3.82 ? 0.1 : 1
  const spark = (k: number) => {
    const a = (t * 0.75 + k / 3 + ph) % 1
    return { x: 86 + Math.sin(k * 7 + t * W * 2) * 5, y: 52 - a * 24, o: (1 - a) * pulse }
  }
  return (
    <svg viewBox="0 0 100 140" style={style} aria-hidden="true">
      <defs>
        <radialGradient id={`wg-${seed}`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor={color} stopOpacity="0.95" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`wr-${seed}`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#222a47" />
          <stop offset="1" stopColor="#0c1020" />
        </linearGradient>
      </defs>
      <g transform={`translate(0 ${bob})`}>
        {/* cloak */}
        <path
          d={`M50 38 C28 42 20 84 14 ${132 + hem} L86 ${132 - hem} C80 84 72 42 50 38Z`}
          fill={`url(#wr-${seed})`}
          stroke={color}
          strokeOpacity="0.55"
          strokeWidth="1.2"
        />
        <path d="M50 44 L50 130" stroke={color} strokeOpacity="0.25" strokeWidth="1" />
        {/* hood and the shadow within */}
        <path d="M28 54 C27 22 41 10 50 10 C59 10 73 22 72 54 C64 44 36 44 28 54Z" fill="#161c36" stroke={color} strokeOpacity="0.5" strokeWidth="1.2" />
        <ellipse cx="50" cy="40" rx="12" ry="13" fill="#05060c" />
        <g opacity={blink} fill={color}>
          <ellipse cx="45" cy="39" rx="2.1" ry="1.5" />
          <ellipse cx="55" cy="39" rx="2.1" ry="1.5" />
        </g>
        {/* scarf in the house colour */}
        <path d="M33 56 C44 66 56 66 67 56 L69 64 C56 74 44 74 31 64Z" fill={color} fillOpacity="0.85" />
        {/* the wand arm, and its light */}
        <path d="M68 74 C76 70 80 62 84 52" stroke="#0c1020" strokeWidth="6" strokeLinecap="round" fill="none" />
        <path d="M68 74 C76 70 80 62 84 52" stroke={color} strokeOpacity="0.5" strokeWidth="1" strokeLinecap="round" fill="none" />
        <circle cx="85" cy="50" r={11 + pulse * 4} fill={`url(#wg-${seed})`} />
        <circle cx="85" cy="50" r="2.2" fill="#fff" />
        {[0, 1, 2].map((k) => {
          const s = spark(k)
          return <circle key={k} cx={s.x} cy={s.y} r="1.1" fill={color} opacity={s.o} />
        })}
      </g>
    </svg>
  )
}

/** a Death Eater: black hood, a bone-white mask, green smoke curling off the cloak */
export function DeathEater({ t = 0, style }: { t?: number; style?: CSSProperties }) {
  const bob = sway(t, 1, 1.2)
  const hem = sway(t, 1, 2, 1)
  const glow = 0.55 + 0.45 * Math.sin(t * W * 2)
  const r = rng(7)
  const wisps = Array.from({ length: 9 }, (_, k) => {
    const a = (t * 0.25 + r()) % 1
    return { x: 26 + r() * 48 + Math.sin(t * W + k) * 6, y: 128 - a * 100, s: 3 + r() * 5, o: Math.sin(a * Math.PI) * 0.5 }
  })
  return (
    <svg viewBox="0 0 100 140" style={style} aria-hidden="true">
      <defs>
        <radialGradient id="de-smoke" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#6bff8f" stopOpacity="0.8" />
          <stop offset="1" stopColor="#6bff8f" stopOpacity="0" />
        </radialGradient>
      </defs>
      {wisps.map((w, k) => (
        <circle key={k} cx={w.x} cy={w.y} r={w.s} fill="url(#de-smoke)" opacity={w.o} />
      ))}
      <g transform={`translate(0 ${bob})`}>
        <path d={`M50 30 C24 36 18 90 10 ${134 + hem} L90 ${134 - hem} C82 90 76 36 50 30Z`} fill="#07070c" stroke="#1d2a22" strokeWidth="1.2" />
        <path d="M30 56 C26 22 42 4 50 4 C58 4 74 22 70 56 C62 46 38 46 30 56Z" fill="#05050a" stroke="#1d2a22" strokeWidth="1.2" />
        {/* the mask */}
        <path d="M39 30 C39 18 61 18 61 30 L59 52 C57 60 43 60 41 52Z" fill="#e6e0cf" stroke="#9c9684" strokeWidth="0.8" />
        <path d="M40 24 C46 21 54 21 60 24" fill="none" stroke="#9c9684" strokeWidth="0.7" />
        <g fill="#04100a">
          <path d="M42.5 31 C44.5 28.5 47.5 28.5 48.5 31 C47.5 33.5 44.5 34 42.5 31Z" />
          <path d="M57.5 31 C55.5 28.5 52.5 28.5 51.5 31 C52.5 33.5 55.5 34 57.5 31Z" />
        </g>
        <g fill="#6bff8f" opacity={glow}>
          <circle cx="45.5" cy="31" r="1.5" />
          <circle cx="54.5" cy="31" r="1.5" />
        </g>
        <path d="M50 35 L48.6 43 L51.4 43Z" fill="#0b0b0b" opacity="0.7" />
        <path d="M44 49 L56 49 M45 52 L55 52 M46.5 55 L53.5 55" stroke="#4a463a" strokeWidth="0.9" />
        {/* the Dark Mark, faint on the cloak */}
        <g transform="translate(50 92)" opacity={0.35 + glow * 0.3} stroke="#6bff8f" strokeWidth="1.1" fill="none" strokeLinecap="round">
          <circle cx="0" cy="-6" r="3" />
          <path d="M-3 -4 L-5 2 M3 -4 L5 2 M0 -3 L0 4" />
          <path d="M-7 8 C-3 4 3 12 7 8" />
        </g>
        <path d="M70 80 C76 86 80 96 82 104" stroke="#07070c" strokeWidth="6" strokeLinecap="round" fill="none" />
        <circle cx="82.5" cy="106" r={3 + glow * 2} fill="url(#de-smoke)" />
      </g>
    </svg>
  )
}

/** the Dark Lord, only as a shadow with two red eyes, smoke breathing round him */
export function DarkLord({ t = 0, style }: { t?: number; style?: CSSProperties }) {
  const bob = sway(t, 1, 1)
  const eye = 0.55 + 0.45 * Math.sin(t * W * 1)
  const r = rng(13)
  const smoke = Array.from({ length: 12 }, (_, k) => {
    const a = (t * 0.25 + r()) % 1
    return { x: 20 + r() * 60 + Math.sin(t * W + k * 2) * 8, y: 138 - a * 120, s: 5 + r() * 9, o: Math.sin(a * Math.PI) * 0.55 }
  })
  return (
    <svg viewBox="0 0 100 150" style={style} aria-hidden="true">
      <defs>
        <radialGradient id="dl-smoke" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#2b0a14" stopOpacity="0.95" />
          <stop offset="1" stopColor="#2b0a14" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="dl-eye" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ff2a3d" stopOpacity="1" />
          <stop offset="1" stopColor="#ff2a3d" stopOpacity="0" />
        </radialGradient>
      </defs>
      {smoke.map((s, k) => (
        <circle key={k} cx={s.x} cy={s.y} r={s.s} fill="url(#dl-smoke)" opacity={s.o} />
      ))}
      <g transform={`translate(0 ${bob})`}>
        <path d="M50 22 C34 28 28 70 20 146 L80 146 C72 70 66 28 50 22Z" fill="#05040a" />
        <ellipse cx="50" cy="32" rx="12" ry="15" fill="#06050b" />
        <circle cx="44.5" cy="31" r={5 + eye * 3} fill="url(#dl-eye)" />
        <circle cx="55.5" cy="31" r={5 + eye * 3} fill="url(#dl-eye)" />
        <ellipse cx="44.5" cy="31" rx="2.4" ry="0.9" fill="#ff7a86" opacity={0.6 + eye * 0.4} />
        <ellipse cx="55.5" cy="31" rx="2.4" ry="0.9" fill="#ff7a86" opacity={0.6 + eye * 0.4} />
        <path d="M49 36 L51 36" stroke="#1a0a10" strokeWidth="1.2" />
        <path d="M30 60 C20 72 14 86 12 100 M70 60 C80 72 86 86 88 100" stroke="#05040a" strokeWidth="7" strokeLinecap="round" fill="none" />
      </g>
    </svg>
  )
}
