import type { ReactNode } from 'react'
import { At } from './Scene1'
import { VESSELS, ease, lerp, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 4, "Seven Stood" (about 36 seconds). Snape remembers the night they moved the boy: seven
 * figures with one borrowed face, so that no one could tell which was real. Seven stood so that one
 * could live. Now there are forty-nine lights and one city, and seven of you.
 *
 * Voice cues (seconds): "do you remember the night they moved the boy" 0.5 | "seven of them in the
 * sky ... one face, borrowed" 4.3 | "six were friends, one was the boy" 10.5 | "no one could tell
 * which, that was the point" 14.5 | "I know that night better than most ... what it cost" 18.8 |
 * "seven stood, so that one could live" 24.6 | "now there are forty-nine lights, and one city" 28.3 |
 * "and seven of you" 32.3
 */
export const SCENE4_SECONDS = 36

const REAL = 3 // the figure that really is the boy (only ever shown once)
const SLOT = (i: number) => (i - 3) * 10.5
const P1 = [3, 5, 0, 6, 2, 4, 1]
const P2 = [5, 1, 4, 2, 6, 0, 3]
const APPEAR = (i: number) => 4.8 + i * 0.5

/** a boy in school robes, round glasses, untidy black hair and a scarf: the face seven people borrowed */
function Figure({ color, scar, glow }: { color: string; scar: number; glow: number }) {
  return (
    <svg viewBox="0 0 40 56" style={{ width: '6em', height: '8.4em', overflow: 'visible', filter: `drop-shadow(0 0 ${0.5 + glow * 0.9}em ${color})` }}>
      {/* robe */}
      <path d="M2 56 C2 40 10 32.5 20 32.5 C30 32.5 38 40 38 56 Z" fill="#0c1024" stroke={color} strokeWidth="0.9" strokeLinejoin="round" />
      <path d="M20 33 L20 56" stroke={color} strokeWidth="0.5" opacity="0.6" />
      {/* neck */}
      <path d="M16.5 27 H23.5 V33 H16.5 Z" fill="#b48f6c" />
      {/* scarf, in the colour of the house the figure ends in */}
      <path d="M11 33.5 Q20 39.5 29 33.5 L30 38 Q20 44.5 10 38 Z" fill={color} opacity="0.92" />
      <path d="M11.4 36 Q20 42 28.6 36" fill="none" stroke="#0c1024" strokeWidth="0.9" opacity="0.55" />
      <path d="M25 38.5 L27 47 L30.5 46 L29 38" fill={color} opacity="0.92" />
      {/* face */}
      <ellipse cx="20" cy="18" rx="8.2" ry="9.4" fill="#d6b18a" />
      <ellipse cx="20" cy="18" rx="8.2" ry="9.4" fill="none" stroke={color} strokeWidth="0.5" opacity="0.7" />
      {/* hair: black and untidy */}
      <path d="M11.4 16 C9.8 7.5 16 3.4 21.5 4 C28 4.3 31 9.5 28.7 16 C27.6 12.6 25.4 10.6 22.4 10.6 C19.4 10.4 15.2 11.6 11.4 16 Z" fill="#08080f" />
      <path d="M12.6 8.6 L10.4 4.6 L16 6.6 M18.2 5.2 L18.6 0.8 L22 4.8 M24.4 5.2 L28 2.6 L28 8 M28.6 11 L32 11.4 L29.6 14" fill="#08080f" stroke="#08080f" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      {/* glasses, eyes, mouth */}
      <circle cx="16.1" cy="18.4" r="3.5" fill="rgba(255,255,255,0.14)" stroke="#2a1a0a" strokeWidth="1.15" />
      <circle cx="23.9" cy="18.4" r="3.5" fill="rgba(255,255,255,0.14)" stroke="#2a1a0a" strokeWidth="1.15" />
      <path d="M19.4 18.2 H20.6" stroke="#2a1a0a" strokeWidth="1.1" />
      <circle cx="16.3" cy="18.6" r="0.9" fill="#1a1208" />
      <circle cx="23.7" cy="18.6" r="0.9" fill="#1a1208" />
      <path d="M17.6 24 Q20 25.4 22.4 24" fill="none" stroke="#7a4f3a" strokeWidth="0.8" strokeLinecap="round" />
      {scar > 0.01 && (
        <path d="M21.4 10.9 L19.4 14.4 L21.7 14 L19.7 17.4" fill="none" stroke="#ff2a35" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - scar} style={{ filter: 'drop-shadow(0 0 0.15em #ff2a35)' }} />
      )}
    </svg>
  )
}

function Caption({ t, a, b, c, d, y, size = 3, gold = false, children }: { t: number; a: number; b: number; c: number; d: number; y: number; size?: number; gold?: boolean; children: ReactNode }) {
  const o = window4(t, a, b, c, d)
  if (o <= 0.001) return null
  return (
    <At y={y} style={{ opacity: o, width: '70em', whiteSpace: 'normal', textAlign: 'center', transform: `translate(-50%, calc(-50% + ${(1 - ease(seg(t, a, b))) * 1.2}em))` }}>
      {gold ? (
        <p className="font-display uppercase text-gold-200" style={{ fontSize: `${size}em`, letterSpacing: '0.4em', textShadow: '0 0 1em rgba(255,200,110,0.5)' }}>{children}</p>
      ) : (
        <p className="font-serif italic leading-tight text-parch-50" style={{ fontSize: `${size}em`, textShadow: '0 0 0.6em rgba(0,0,0,0.9), 0 0 1.6em rgba(0,0,0,0.8)' }}>{children}</p>
      )}
    </At>
  )
}

export function Scene4({ t }: { t: number }) {
  const r = rng(31)
  const dust = Array.from({ length: 36 }, () => ({ x: r() * 100, y: r() * 100, s: 0.12 + r() * 0.2, ph: r() * 6, sp: 0.01 + r() * 0.02 }))
  const rd = rng(49)
  const far = Array.from({ length: 49 }, () => ({ x: (rd() - 0.5) * 74, y: (rd() - 0.5) * 38, d: rd() * 0.9, ph: rd() * 6 }))

  const room = ease(seg(t, 0, 2.5)) * (1 - ease(seg(t, 34.4, 35.8)))
  const s1 = ease(seg(t, 14.6, 16.4))
  const s2 = ease(seg(t, 16.4, 18.0))
  const toRing = ease(seg(t, 24.6, 27))
  const widen = ease(seg(t, 32.3, 34))
  const colourise = ease(seg(t, 32.3, 33.4))
  const flame = ease(seg(t, 21.5, 24)) * (1 - 0.0 * toRing)
  const realOn = window4(t, 10.8, 11.6, 13.4, 14.4)

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 46%, rgba(30,42,86,0.26) 0%, rgba(30,42,86,0.2) 12%, rgba(30,42,86,0.14) 24%, rgba(30,42,86,0.09) 36%, rgba(30,42,86,0.05) 48%, rgba(30,42,86,0.022) 60%, rgba(30,42,86,0.006) 72%, rgba(30,42,86,0) 85%)',
          opacity: room * (0.7 + 0.3 * Math.sin(t * 0.8)),
        }}
      />
      {dust.map((d, i) => (
        <span key={i} className="absolute rounded-full bg-parch-100" style={{ left: `${d.x + Math.sin(t * 0.3 + d.ph) * 2}%`, top: `${(d.y + t * d.sp * 100) % 100}%`, width: `${d.s}em`, height: `${d.s}em`, opacity: (0.05 + 0.1 * Math.abs(Math.sin(t * 0.6 + d.ph))) * room }} />
      ))}

      {/* the forty-nine lights of the last scene, small and far, behind everything */}
      {far.map((f, i) => {
        const on = ease(seg(t, 28.3 + f.d * 2.2, 29.6 + f.d * 2.2)) * (1 - ease(seg(t, 34.4, 35.6)))
        if (on <= 0.01) return null
        const c = VESSELS[Math.floor(i / 7)].color
        return (
          <At key={i} x={f.x + Math.sin(t * 0.4 + f.ph) * 0.8} y={f.y + Math.cos(t * 0.35 + f.ph) * 0.8} style={{ opacity: on * (0.6 + 0.4 * Math.sin(t * 2 + i)) }}>
            <div style={{ width: '0.6em', height: '0.6em', borderRadius: 9999, background: '#fffaf0', boxShadow: `0 0 0.8em 0.2em ${c}` }} />
          </At>
        )
      })}

      {/* the light they are guarding: a single small flame */}
      {flame > 0.01 && (
        <>
          <At x={0} y={2} style={{ opacity: flame * 0.8 }}>
            <div style={{ width: `${10 + toRing * 6}em`, height: `${10 + toRing * 6}em`, borderRadius: 9999, background: 'radial-gradient(circle closest-side, rgba(255,190,90,0.3), transparent 100%)', transform: `scale(${0.9 + 0.1 * Math.sin(t * 9) * Math.sin(t * 5.3)})` }} />
          </At>
          <At x={0} y={2} style={{ opacity: flame, transform: `translate(-50%, -50%) skewX(${Math.sin(t * 7) * 3}deg)` }}>
            <div style={{ width: '0.8em', height: '1.8em', borderRadius: '50% 50% 50% 50% / 62% 62% 38% 38%', background: 'radial-gradient(ellipse at 50% 70%, #fff7d0 0%, #ffc45a 45%, rgba(255,120,30,0) 100%)', boxShadow: '0 0 2em 0.5em rgba(255,170,60,0.5)' }} />
          </At>
        </>
      )}

      {/* the seven figures, all with the same borrowed face */}
      {Array.from({ length: 7 }, (_, i) => {
        const a = ease(seg(t, APPEAR(i), APPEAR(i) + 0.9))
        if (a <= 0.01) return null
        const row1 = lerp(SLOT(i), SLOT(P1[i]), s1)
        const rowX = lerp(row1, SLOT(P2[i]), s2)
        const hop = (Math.sin(s1 * Math.PI) + Math.sin(s2 * Math.PI)) * (i % 2 ? 2.2 : -2.2)
        const angle = -Math.PI / 2 + (i / 7) * Math.PI * 2
        const rx = lerp(19, 33, widen)
        const ry = lerp(11.5, 15.5, widen)
        const ringX = Math.cos(angle) * rx
        const ringY = 2 + Math.sin(angle) * ry
        const x = lerp(rowX, ringX, toRing)
        const y = lerp(2 + Math.sin(t * 1.2 + i) * 0.3 + hop, ringY, toRing)
        const colour = mix('#b3262c', VESSELS[i].color, colourise)
        const real = i === REAL ? realOn : 0
        const dim = 1 - 0.55 * ease(seg(t, 19.2, 20.6)) * (1 - ease(seg(t, 23.6, 24.6)))
        return (
          <At key={i} x={x} y={y} style={{ opacity: a * dim, transform: `translate(-50%, -50%) scale(${lerp(1, 0.78, toRing)})` }}>
            <Figure color={colour} scar={real} glow={real + colourise * 0.8} />
          </At>
        )
      })}

      <Caption t={t} a={4.6} b={5.4} c={9.2} d={10.2} y={-17} size={2.4} gold>Seven Potters</Caption>
      <Caption t={t} a={24.7} b={25.5} c={27.4} d={28.2} y={18} size={3}>Seven stood so that one could live.</Caption>
      <Caption t={t} a={33.0} b={33.6} c={34.6} d={35.4} y={0} size={3.6} gold>Seven of you</Caption>

      <div className="absolute inset-0 bg-black" style={{ opacity: 1 - ease(seg(t, 0.1, 0.9)) }} />
    </div>
  )
}

/** linear mix of two #rrggbb colours */
function mix(a: string, b: string, k: number) {
  const p = (c: string, o: number) => parseInt(c.slice(1 + o, 3 + o), 16)
  const ch = (o: number) => Math.round(lerp(p(a, o), p(b, o), k)).toString(16).padStart(2, '0')
  return `#${ch(0)}${ch(2)}${ch(4)}`
}

