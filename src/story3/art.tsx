import type { CSSProperties } from 'react'
import { rng } from '../story/helpers'

/**
 * Drawings for the third film: clean silhouettes and glowing line work, in the way the films frame
 * their people (a high-collared profile, a pale slit-nosed face, a silver mask) rather than cartoon faces.
 * Every drawing is an SVG that is a pure function of its props, so it renders identically frame by frame.
 */

/** Hogwarts on the skyline. `lit` (0..1) is how many windows are warm. */
export function Castle({ lit = 0, t = 0, style }: { lit?: number; t?: number; style?: CSSProperties }) {
  const towers = [
    { x: 14, w: 12, top: 44, roof: 22 },
    { x: 42, w: 9, top: 32, roof: 20 },
    { x: 72, w: 15, top: 20, roof: 34 },
    { x: 108, w: 10, top: 36, roof: 18 },
    { x: 136, w: 17, top: 26, roof: 28 },
    { x: 170, w: 9, top: 40, roof: 20 },
    { x: 198, w: 13, top: 46, roof: 20 },
  ]
  const r = rng(5)
  const wins: { x: number; y: number; k: number; ph: number }[] = []
  towers.forEach((tw) => {
    for (let y = tw.top + 7; y < 90; y += 10) wins.push({ x: tw.x + tw.w / 2 - 1, y, k: r(), ph: r() * 6 })
  })
  for (let x = 12; x < 226; x += 8) wins.push({ x, y: 74 + (r() > 0.5 ? 0 : 9), k: r(), ph: r() * 6 })
  return (
    <svg viewBox="0 0 240 100" preserveAspectRatio="xMidYMax meet" style={style} aria-hidden="true">
      <rect x="6" y="64" width="228" height="40" fill="#04060d" />
      <path d="M6 64 H234 M6 64 v-3 h6 v3 M20 64 v-3 h6 v3 M60 64 v-3 h6 v3 M92 64 v-3 h6 v3 M120 64 v-3 h6 v3 M160 64 v-3 h6 v3 M184 64 v-3 h6 v3 M214 64 v-3 h6 v3" stroke="#04060d" strokeWidth="1" />
      {towers.map((tw) => (
        <g key={tw.x}>
          <rect x={tw.x} y={tw.top} width={tw.w} height={100 - tw.top} fill="#04060d" />
          <path d={`M${tw.x - 1.5} ${tw.top} L${tw.x + tw.w / 2} ${tw.top - tw.roof} L${tw.x + tw.w + 1.5} ${tw.top}Z`} fill="#04060d" />
        </g>
      ))}
      {wins.map((w, i) => {
        const on = lit > w.k ? 1 : 0
        const flick = 0.75 + 0.25 * Math.sin(t * 2.2 + w.ph)
        return <rect key={i} x={w.x} y={w.y} width="2" height="3.2" rx="0.4" fill="#ffc766" opacity={on * flick} style={{ filter: 'drop-shadow(0 0 1.2px #ffb347)' }} />
      })}
    </svg>
  )
}

/** the seven vessels' small emblems (shared with the earlier films) are in story/helpers; this is the Dark Mark */
export function DarkMark({ glow = 1, t = 0, style }: { glow?: number; t?: number; style?: CSSProperties }) {
  const pulse = 0.85 + 0.15 * Math.sin(t * 2.4)
  return (
    <svg viewBox="0 0 100 110" style={{ ...style, filter: `drop-shadow(0 0 ${3 * glow}px #3dff8a) drop-shadow(0 0 ${9 * glow}px rgba(61,255,138,0.55))`, opacity: glow * pulse }} aria-hidden="true">
      <g fill="none" stroke="#7dffb0" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        <path d="M28 42 C28 20 72 20 72 42 C72 51 67 55 63 57 V64 H37 V57 C33 55 28 51 28 42Z" />
        <ellipse cx="40.5" cy="43" rx="5.5" ry="6.5" />
        <ellipse cx="59.5" cy="43" rx="5.5" ry="6.5" />
        <path d="M50 49 L46.5 56 H53.5Z" />
        <path d="M42 64 V70 M47 64 V70 M53 64 V70 M58 64 V70" />
        <path d="M50 66 C36 80 66 84 52 96 C46 102 60 106 70 98 C77 92 70 86 63 89" />
        <path d="M63 89 L72 86 L67 94" />
      </g>
    </svg>
  )
}

/** a silver Death Eater mask in a black hood. `eye` (0..1) lights the eyes green. */
export function DeathEater({ eye = 0.4, style }: { eye?: number; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 60 84" style={style} aria-hidden="true">
      <defs>
        <linearGradient id="de-silver" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#eef0e6" />
          <stop offset="1" stopColor="#8f958c" />
        </linearGradient>
      </defs>
      <path d="M30 2 C12 4 6 22 8 40 C9 52 6 68 1 82 H59 C54 68 51 52 52 40 C54 22 48 4 30 2Z" fill="#06070c" stroke="#1d2c26" strokeWidth="0.8" />
      <path d="M19 15 C19 11 41 11 41 15 C42 28 41 41 37 51 C35 56 32 59 30 59 C28 59 25 56 23 51 C19 41 18 28 19 15Z" fill="url(#de-silver)" />
      <path d="M21.5 22 C25 20 27 22 28.5 24 M38.5 22 C35 20 33 22 31.5 24" fill="none" stroke="#4a4f48" strokeWidth="0.8" strokeLinecap="round" />
      <path d="M23.2 25 C25 22.6 28 23.4 28.4 25.4 C27.4 28.4 24.6 28.6 23.2 25Z" fill="#05060a" />
      <path d="M36.8 25 C35 22.6 32 23.4 31.6 25.4 C32.6 28.4 35.4 28.6 36.8 25Z" fill="#05060a" />
      <circle cx="26" cy="25.6" r="1.1" fill="#4dff94" opacity={eye} style={{ filter: 'drop-shadow(0 0 1.4px #4dff94)' }} />
      <circle cx="34" cy="25.6" r="1.1" fill="#4dff94" opacity={eye} style={{ filter: 'drop-shadow(0 0 1.4px #4dff94)' }} />
      <path d="M30 28 V39 M28.4 40 H31.6" fill="none" stroke="#5c615a" strokeWidth="0.9" strokeLinecap="round" />
      <path d="M21.8 33 C23 41 26 47 29 51 M38.2 33 C37 41 34 47 31 51" fill="none" stroke="#6b706a" strokeWidth="0.7" strokeLinecap="round" />
      <path d="M26.5 47 H33.5 M27 49.4 H33" fill="none" stroke="#5c615a" strokeWidth="0.8" strokeLinecap="round" />
    </svg>
  )
}

/** the Dark Lord: pale slit-nosed face, red eyes, a black robe and long hands. `raise` lifts the arms. */
export function Voldemort({ raise = 0, eyes = 1, t = 0, style }: { raise?: number; eyes?: number; t?: number; style?: CSSProperties }) {
  const sway = Math.sin(t * 0.8) * 0.8
  const hand = (side: 1 | -1) => {
    const sx = 50 + side * 20
    const hx = 50 + side * (34 - raise * 8)
    const hy = 104 - raise * 50
    return (
      <g>
        <path d={`M${sx} 54 Q${50 + side * 36} ${74 - raise * 14} ${hx} ${hy}`} fill="none" stroke="#04050a" strokeWidth="8" strokeLinecap="round" />
        <g stroke="#cfd1c6" strokeWidth="1.1" strokeLinecap="round" fill="none">
          <path d={`M${hx} ${hy} l${side * 1.5} ${-10 + raise * 3}`} />
          <path d={`M${hx} ${hy} l${side * 4.5} ${-9 + raise * 3}`} />
          <path d={`M${hx} ${hy} l${side * 7} ${-6 + raise * 2}`} />
          <path d={`M${hx} ${hy} l${side * -1.8} ${-9 + raise * 3}`} />
        </g>
        <ellipse cx={hx} cy={hy} rx="2.6" ry="3.2" fill="#cfd1c6" />
      </g>
    )
  }
  return (
    <svg viewBox="0 0 100 172" style={style} aria-hidden="true">
      <g transform={`translate(${sway} 0)`}>
        <path d="M50 36 C32 38 26 54 22 84 L10 170 H90 L78 84 C74 54 68 38 50 36Z" fill="#04050a" stroke="#1a1c26" strokeWidth="0.6" />
        <path d="M50 40 V170" stroke="#11131c" strokeWidth="0.8" />
        {hand(1)}
        {hand(-1)}
        <rect x="45" y="30" width="10" height="9" fill="#bfc1b6" />
        <ellipse cx="50" cy="20" rx="10.8" ry="15.5" fill="#d3d4c9" />
        <path d="M39.4 22 C40 31 45 36 50 36 C55 36 60 31 60.6 22 C57 30 43 30 39.4 22Z" fill="#aeb0a4" opacity="0.55" />
        <g opacity={eyes} style={{ filter: 'drop-shadow(0 0 2.2px #ff2a38)' }}>
          <path d="M41.2 18.4 Q45 15 48.8 18.4 Q45 20.4 41.2 18.4Z" fill="#ff3340" />
          <path d="M51.2 18.4 Q55 15 58.8 18.4 Q55 20.4 51.2 18.4Z" fill="#ff3340" />
          <path d="M44.6 16.6 V20 M55.4 16.6 V20" stroke="#14020a" strokeWidth="0.9" />
        </g>
        <path d="M47.4 26 Q48.4 29 49.4 27 M52.6 26 Q51.6 29 50.6 27" fill="none" stroke="#6d6f68" strokeWidth="0.9" strokeLinecap="round" />
        <path d="M45.5 34 Q50 36 54.5 34" fill="none" stroke="#7c7e75" strokeWidth="0.7" strokeLinecap="round" />
      </g>
    </svg>
  )
}

/** Snape in profile: shoulder-length hair, a hooked nose, a high buttoned collar, a long coat. */
export function SnapeProfile({ rim = '#cfe2ff', style }: { rim?: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 100 172" style={style} aria-hidden="true">
      <path
        d="M26 68 C30 54 30 40 31 28 C32 12 42 4 52 6 C60 8 64 14 64 22 L65 28 L63 31 L72 40 L64 42 L65 45 L63 48 L64 51 L60 54 L56 56 L56 62 L64 65 L64 76 C74 82 78 98 80 122 L86 172 H12 L18 122 C20 100 24 84 30 74 L34 70Z"
        fill="#04050a"
        stroke={rim}
        strokeWidth="0.7"
        strokeLinejoin="round"
      />
      <path d="M56 62 L58 74 L50 76" fill="none" stroke={rim} strokeWidth="0.55" opacity="0.7" />
      <path d="M62 80 L66 172" fill="none" stroke={rim} strokeWidth="0.5" opacity="0.55" />
      <g fill={rim} opacity="0.7">
        {[88, 100, 112, 124, 136, 148, 160].map((y, i) => (
          <circle key={y} cx={62.6 + i * 0.55} cy={y} r="0.8" />
        ))}
      </g>
    </svg>
  )
}

/** the Pensieve: a carved stone basin of silver memory. `t` ripples it. */
export function Pensieve({ t = 0, glow = 1, style }: { t?: number; glow?: number; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 120 70" style={style} aria-hidden="true">
      <defs>
        <radialGradient id="pen-fluid" cx="0.5" cy="0.5" r="0.55">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#bcd4ff" />
          <stop offset="1" stopColor="#6f8fd0" />
        </radialGradient>
        <linearGradient id="pen-stone" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#262b3c" />
          <stop offset="1" stopColor="#0b0d16" />
        </linearGradient>
      </defs>
      <path d="M50 58 L45 68 H75 L70 58Z" fill="#0d0f18" stroke="#3a4260" strokeWidth="0.5" />
      <path d="M14 24 C14 46 36 58 60 58 C84 58 106 46 106 24Z" fill="url(#pen-stone)" stroke="#4a5478" strokeWidth="0.6" />
      <g stroke="#7e8fc4" strokeWidth="0.6" fill="none" opacity="0.7" strokeLinecap="round">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <path key={i} d={`M${24 + i * 12} ${38 + Math.sin(i) * 0 + (i === 0 || i === 6 ? 3 : i === 1 || i === 5 ? 1 : -1)} l0 6 m-2 -3 h4`} />
        ))}
      </g>
      <ellipse cx="60" cy="24" rx="46" ry="11" fill="#12151f" stroke="#5a668e" strokeWidth="0.7" />
      <ellipse cx="60" cy="24" rx="40" ry="8.4" fill="url(#pen-fluid)" opacity={0.55 + 0.45 * glow} style={{ filter: `drop-shadow(0 0 ${5 * glow}px #bcd4ff)` }} />
      {[0, 1, 2].map((k) => {
        const p = ((t * 0.35 + k / 3) % 1)
        return <ellipse key={k} cx="60" cy="24" rx={4 + p * 34} ry={1.2 + p * 7} fill="none" stroke="#ffffff" strokeWidth="0.5" opacity={(1 - p) * 0.8 * glow} />
      })}
    </svg>
  )
}

/** a team's banner: a swallow-tailed standard in the team's colour with its number */
export function Banner({ color, label, style }: { color: string; label: string; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 30 64" style={{ ...style, overflow: 'visible' }} aria-hidden="true">
      <path d="M3 0 H27 V52 L15 63 L3 52Z" fill="#0b0e1a" stroke={color} strokeWidth="1" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 3px ${color})` }} />
      <path d="M6.5 4 H23.5 V49.5 L15 57.5 L6.5 49.5Z" fill="none" stroke={color} strokeWidth="0.4" opacity="0.6" />
      <circle cx="15" cy="22" r="6.4" fill="none" stroke={color} strokeWidth="0.7" opacity="0.9" />
      <text x="15" y="25.4" textAnchor="middle" fontFamily="Cinzel, Georgia, serif" fontSize="9" fill={color} style={{ filter: `drop-shadow(0 0 1.5px ${color})` }}>
        {label}
      </text>
      <path d="M11 38 H19 M12.5 42 H17.5" stroke={color} strokeWidth="0.5" opacity="0.7" />
    </svg>
  )
}

/** a small seated-in-the-crowd person: head and shoulders, for the team rows */
export function Person({ color, mask = 0, style }: { color: string; mask?: number; style?: CSSProperties }) {
  return (
    <svg viewBox="0 0 20 28" style={{ ...style, overflow: 'visible' }} aria-hidden="true">
      <path d="M2 28 C2 19 6 16.5 10 16.5 C14 16.5 18 19 18 28Z" fill="#0a0d1a" stroke={mask > 0.5 ? '#46ff92' : color} strokeWidth="0.8" />
      <circle cx="10" cy="9.5" r="5.6" fill="#0a0d1a" stroke={mask > 0.5 ? '#46ff92' : color} strokeWidth="0.8" />
      {mask > 0.01 && (
        <g opacity={mask}>
          <path d="M6.2 6.4 C6.2 4.4 13.8 4.4 13.8 6.4 C14 10 13 13.6 10 15 C7 13.6 6 10 6.2 6.4Z" fill="#d9dccf" />
          <path d="M7.6 8 L9.2 8.6 M12.4 8 L10.8 8.6" stroke="#05060a" strokeWidth="1.1" strokeLinecap="round" />
        </g>
      )}
    </svg>
  )
}
