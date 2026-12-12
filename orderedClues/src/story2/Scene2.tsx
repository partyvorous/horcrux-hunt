import { At } from './Scene1'
import { ease, easeOut, lerp, rng, seg, window4 } from '../story/helpers'
import { VESSELS, VESSEL_PATHS } from '../story/helpers'

/**
 * Scene 2, "What You Saw, and What I Saw" (about 39 seconds). The seven things the world remembers
 * as endings: a diary, a ring, a locket, a cup, a diadem, a serpent, and Harry Potter. Each one breaks, and
 * from each rise seven lights: 7 x 7 = 49 echoes. They are not pieces of a soul. They scatter into
 * the dark, and the next scene follows them to where they land.
 *
 * Voice cues (seconds): "you were told it ended seven times" 0.8 | a diary 4.2, a ring 5.2, a locket
 * 6.2, a cup 7.2, a diadem 8.2, a serpent 9.2, Harry Potter 10.2 | "each time one fell" 12.3 | "I saw
 * what escaped" 16.2 | "seven lights from each ... echoes" 18.2 | "seven vessels, seven echoes each" 24.2 |
 * "forty-nine" 27.4 | "they did not vanish ... somewhere" 30.3 | "and no one watched where" 34.6
 */
export const SCENE2_SECONDS = 39

const NAMES = ['The Diary', 'The Ring', 'The Locket', 'The Cup', 'The Diadem', 'The Serpent', 'Harry Potter']
const DRAW_AT = (i: number) => 4.2 + i * 1.0
const BREAK_AT = (i: number) => 12.6 + i * 0.3
const RELEASE_AT = (i: number, k: number) => 18.4 + i * 0.3 + k * 0.12
const SCATTER_AT = 27.4
const VX = (i: number) => -30 + i * 10 // vessel x (em from centre)
const VY = 9
const HOME_Y = (k: number) => 2 - k * 2.6

export function Scene2({ t }: { t: number }) {
  const r = rng(77)
  const dust = Array.from({ length: 36 }, () => ({ x: r() * 100, y: r() * 100, s: 0.12 + r() * 0.2, ph: r() * 6, sp: 0.01 + r() * 0.02 }))
  // where each of the 49 lights finally drifts to (the same every frame)
  const rd = rng(49)
  const far = Array.from({ length: 49 }, () => ({ x: (rd() - 0.5) * 74, y: (rd() - 0.5) * 38, d: rd() * 0.9, ph: rd() * 6 }))

  const room = ease(seg(t, 0, 3)) * (1 - ease(seg(t, 37.2, 38.8)))
  const vesselsFade = 1 - ease(seg(t, 32, 34))
  const title = window4(t, 1.0, 1.6, 3.2, 3.9)
  const times = window4(t, 24.4, 24.9, 26.6, 27.3)
  const num = window4(t, 27.6, 28.3, 33.5, 35.5)

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 50% 42%, rgba(30,42,86,0.26) 0%, rgba(30,42,86,0.2) 12%, rgba(30,42,86,0.14) 24%, rgba(30,42,86,0.09) 36%, rgba(30,42,86,0.05) 48%, rgba(30,42,86,0.022) 60%, rgba(30,42,86,0.006) 72%, rgba(30,42,86,0) 85%)',
          opacity: room * (0.7 + 0.3 * Math.sin(t * 0.8)),
        }}
      />
      {dust.map((d, i) => (
        <span key={i} className="absolute rounded-full bg-parch-100" style={{ left: `${d.x + Math.sin(t * 0.3 + d.ph) * 2}%`, top: `${(d.y + t * d.sp * 100) % 100}%`, width: `${d.s}em`, height: `${d.s}em`, opacity: (0.05 + 0.1 * Math.abs(Math.sin(t * 0.6 + d.ph))) * room }} />
      ))}

      {/* "you were told it ended seven times" */}
      <At y={-2} style={{ opacity: title * 0.9 }}>
        <p className="font-display uppercase text-parch-100" style={{ fontSize: '2.2em', letterSpacing: '0.4em', textShadow: '0 0 1em rgba(255,200,110,0.45)' }}>Seven endings</p>
      </At>

      {/* the seven vessels, drawn one by one in gold, broken one by one */}
      {VESSELS.map((v, i) => {
        const draw = ease(seg(t, DRAW_AT(i), DRAW_AT(i) + 0.8))
        if (draw <= 0.002) return null
        const brk = BREAK_AT(i)
        const flash = Math.max(0, 1 - Math.abs(t - (brk + 0.12)) / 0.35)
        const broken = ease(seg(t, brk, brk + 0.6))
        const alive = 1 - 0.68 * broken
        const crack = ease(seg(t, brk, brk + 0.3))
        const nameOn = ease(seg(t, DRAW_AT(i) + 0.3, DRAW_AT(i) + 0.9))
        const breath = 1 + 0.04 * Math.sin(t * 1.6 + i)
        return (
          <div key={v.name} style={{ opacity: vesselsFade }}>
            <At x={VX(i)} y={VY} style={{ opacity: draw * alive }}>
              <div style={{ width: '9em', height: '9em', borderRadius: 9999, background: 'radial-gradient(circle closest-side, rgba(255,214,130,0.22), transparent 100%)', transform: `scale(${breath})` }} />
            </At>
            <At x={VX(i)} y={VY} style={{ opacity: draw * alive }}>
              <svg viewBox="0 0 48 48" style={{ width: '6em', height: '6em', overflow: 'visible', filter: `drop-shadow(0 0 ${0.4 + flash * 1.4}em rgba(255,210,120,${0.7 + flash * 0.3}))` }}>
                <path d={VESSEL_PATHS[i]} fill="none" stroke={flash > 0.2 ? '#fff6dc' : '#f1cf86'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
                {crack > 0 && (
                  <path d="M25 2 L21 15 L28 23 L21 33 L26 46" fill="none" stroke={`rgba(255,255,255,${0.85 * (1 - broken * 0.6)})`} strokeWidth="1.1" strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - crack} />
                )}
              </svg>
            </At>
            <At x={VX(i)} y={VY + 5.6} style={{ opacity: nameOn * (0.75 - 0.35 * broken) }}>
              <span className="font-display uppercase text-gold-200" style={{ fontSize: '0.95em', letterSpacing: '0.22em' }}>{NAMES[i]}</span>
            </At>
            {flash > 0.01 && (
              <At x={VX(i)} y={VY} style={{ opacity: flash * 0.8 }}>
                <div style={{ width: `${5 + (1 - flash) * 10}em`, height: `${5 + (1 - flash) * 10}em`, borderRadius: 9999, border: '0.1em solid rgba(255,240,200,0.9)' }} />
              </At>
            )}
          </div>
        )
      })}

      {/* the lights: seven rise from each vessel, then all forty-nine drift out into the dark */}
      {VESSELS.flatMap((v, i) =>
        Array.from({ length: 7 }, (_, k) => {
          const born = RELEASE_AT(i, k)
          const up = easeOut(seg(t, born, born + 1.1))
          if (up <= 0.002) return null
          const n = i * 7 + k
          const f = far[n]
          const go = easeOut(seg(t, SCATTER_AT + f.d * 0.6, SCATTER_AT + f.d * 0.6 + 3.4))
          const bob = Math.sin(t * 1.3 + n) * 0.25 * (1 - go)
          const x = lerp(VX(i), f.x, go) + Math.sin(t * 0.4 + f.ph) * 0.8 * go
          const y = lerp(lerp(VY - 3, HOME_Y(k), up), f.y, go) + bob + Math.cos(t * 0.35 + f.ph) * 0.8 * go
          const size = lerp(1.0, 0.55, go)
          const pulse = 0.75 + 0.25 * Math.sin(t * 2.2 + n * 1.7)
          const ripple = 1 + 0.5 * Math.max(0, 1 - Math.abs(t - (24.7 + i * 0.2)) / 0.5) * (1 - go)
          const dim = 1 - 0.3 * go
          return (
            <div key={n}>
              <At x={x} y={y} style={{ opacity: up * dim * 0.9 * pulse }}>
                <div style={{ width: `${4.2 * ripple}em`, height: `${4.2 * ripple}em`, borderRadius: 9999, background: `radial-gradient(circle closest-side, ${v.color}88, ${v.color}22 55%, transparent 100%)` }} />
              </At>
              <At x={x} y={y} style={{ opacity: up * dim }}>
                <div style={{ width: `${size * ripple}em`, height: `${size * ripple}em`, borderRadius: 9999, background: '#fffaf0', boxShadow: `0 0 0.9em 0.25em ${v.color}` }} />
              </At>
            </div>
          )
        }),
      )}

      {/* "seven vessels, seven echoes each" */}
      <At y={-19} style={{ opacity: times }}>
        <p className="font-display uppercase text-gold-200" style={{ fontSize: '1.8em', letterSpacing: '0.5em', textShadow: '0 0 1em rgba(255,200,110,0.5)' }}>7 × 7</p>
      </At>

      {/* forty-nine */}
      {num > 0.01 && (
        <At y={-6} style={{ opacity: num }}>
          <p className="gold-text font-display" style={{ fontSize: '11em', lineHeight: 1, letterSpacing: '0.12em', textShadow: '0 0 0.4em rgba(255,200,110,0.55)' }}>49</p>
        </At>
      )}
      {num > 0.01 && (
        <At y={4} style={{ opacity: num * 0.85 }}>
          <p className="font-display uppercase text-parch-100" style={{ fontSize: '1.5em', letterSpacing: '0.6em' }}>Echoes</p>
        </At>
      )}

      <div className="absolute inset-0 bg-black" style={{ opacity: 1 - ease(seg(t, 0.1, 0.8)) }} />
    </div>
  )
}
