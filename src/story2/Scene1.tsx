import type { CSSProperties, ReactNode } from 'react'
import { ease, easeOut, lerp, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 1, "The Count" (about 56 seconds). A dark room and a voice: Snape counts to seven aloud.
 * Seven stars light one by one: the Saptarishi, the seven sages, the shape of the Big Dipper.
 * Then everyone "stopped counting", and the stars go out.
 *
 * Voice cues (seconds): sit down 2.8 | count with me 7.0 | one 10.0 two 11.8 three 13.6 four 15.4
 * five 17.2 six 19.0 seven 20.9 | "seven, the most powerfully magical number" 24.5 | "the whole
 * wizarding world" 36.0 | "then they stopped counting" 46.8 | "that was the mistake" 50.5
 */
export const SCENE1_SECONDS = 56

export function At({ x = 0, y = 0, children, style }: { x?: number; y?: number; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="absolute" style={{ left: `calc(50% + ${x}em)`, top: `calc(50% + ${y}em)`, transform: 'translate(-50%, -50%)', whiteSpace: 'nowrap', ...style }}>
      {children}
    </div>
  )
}

// the Saptarishi, drawn as the Big Dipper: three stars of the handle, then the bowl (em from centre)
const STARS = [
  { x: -27, y: -6, n: 'I', at: 10.0 },
  { x: -18, y: -8.5, n: 'II', at: 11.8 },
  { x: -9, y: -6, n: 'III', at: 13.6 },
  { x: -0.5, y: -2.5, n: 'IV', at: 15.4 },
  { x: 1.5, y: 5.5, n: 'V', at: 17.2 },
  { x: 15, y: 6.5, n: 'VI', at: 19.0 },
  { x: 15.5, y: -2, n: 'VII', at: 20.9 },
]
const OUT_AT = 46.8 // the stars go out, last first

const star = (i: number, t: number) => {
  const s = STARS[i]
  const born = ease(seg(t, s.at, s.at + 0.7))
  const flare = Math.max(0, 1 - Math.abs(t - (s.at + 0.35)) / 0.7)
  const dies = ease(seg(t, OUT_AT + (6 - i) * 0.28, OUT_AT + (6 - i) * 0.28 + 0.5))
  return { s, light: born * (1 - dies), flare, born }
}

/** the candle, "Sit down. Be quiet.", then it gutters out as the counting begins */
function Candle({ t }: { t: number }) {
  const on = ease(seg(t, 2.6, 3.8)) * (1 - ease(seg(t, 9.2, 9.9)))
  if (on <= 0.001) return null
  const flick = 0.85 + 0.15 * Math.sin(t * 9) * Math.sin(t * 5.3)
  const smoke = ease(seg(t, 9.2, 10.4)) * (1 - ease(seg(t, 10.4, 12.4)))
  return (
    <>
      <At x={0} y={9} style={{ opacity: on }}>
        <div style={{ width: '16em', height: '16em', borderRadius: 9999, background: 'radial-gradient(circle closest-side, rgba(255,190,90,0.28), transparent 100%)', transform: `scale(${flick})` }} />
      </At>
      <At x={0} y={9.4} style={{ opacity: on }}>
        <div style={{ width: '1.1em', height: '3.4em', background: 'linear-gradient(#efe3c2, #cbbd96)', borderRadius: '0.2em' }} />
      </At>
      <At x={0} y={6.9} style={{ opacity: on, transform: `translate(-50%, -50%) scale(${flick}) skewX(${Math.sin(t * 7) * 3}deg)` }}>
        <div style={{ width: '0.9em', height: '2em', borderRadius: '50% 50% 50% 50% / 62% 62% 38% 38%', background: 'radial-gradient(ellipse at 50% 70%, #fff7d0 0%, #ffc45a 45%, rgba(255,120,30,0) 100%)', boxShadow: '0 0 2em 0.5em rgba(255,170,60,0.5)' }} />
      </At>
      {smoke > 0 && (
        <At x={Math.sin(t * 2) * 0.8} y={5.5 - (t - 9.2) * 1.4} style={{ opacity: smoke * 0.5 }}>
          <div style={{ width: '1.6em', height: '5em', borderRadius: 9999, background: 'radial-gradient(ellipse, rgba(200,200,210,0.5), transparent 70%)' }} />
        </At>
      )}
    </>
  )
}

export function Scene1({ t }: { t: number }) {
  // faint dust drifting in the dark
  const r = rng(21)
  const dust = Array.from({ length: 40 }, () => ({ x: r() * 100, y: r() * 100, s: 0.12 + r() * 0.2, ph: r() * 6, sp: 0.01 + r() * 0.02 }))
  const hum = ease(seg(t, 0, 3)) * (1 - ease(seg(t, 53, 54.5)))
  const lines = ease(seg(t, 22, 24.5)) * (1 - ease(seg(t, OUT_AT, OUT_AT + 1.2)))
  const seven = ease(seg(t, 26, 28.5)) * (1 - ease(seg(t, 34, 35.5)))
  const word = (a: number, b: number, c: number, d: number) => window4(t, a, b, c, d)
  const SEVEN_DRAW = seg(t, 26.4, 29.4)

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      {/* the room: nearly black, with a slow breath of blue */}
      <div
        className="absolute inset-0"
        style={{
          // many soft stops, so the very dark glow has no visible rings
          background:
            'radial-gradient(ellipse at 50% 38%, rgba(30,42,86,0.26) 0%, rgba(30,42,86,0.2) 12%, rgba(30,42,86,0.14) 24%, rgba(30,42,86,0.09) 36%, rgba(30,42,86,0.05) 48%, rgba(30,42,86,0.022) 60%, rgba(30,42,86,0.006) 72%, rgba(30,42,86,0) 85%)',
          opacity: hum * (0.7 + 0.3 * Math.sin(t * 0.8)),
        }}
      />
      {dust.map((d, i) => (
        <span key={i} className="absolute rounded-full bg-parch-100" style={{ left: `${d.x + Math.sin(t * 0.3 + d.ph) * 2}%`, top: `${(d.y + t * d.sp * 100) % 100}%`, width: `${d.s}em`, height: `${d.s}em`, opacity: 0.05 + 0.1 * Math.abs(Math.sin(t * 0.6 + d.ph)) }} />
      ))}

      <Candle t={t} />

      {/* the seven stars */}
      <div className="absolute inset-0" style={{ transform: `translateY(${lerp(0, -2.5, seg(t, 24, 46))}em)` }}>
        {STARS.map((s, i) => {
          const st = star(i, t)
          if (st.light <= 0.002) return null
          return (
            <div key={i}>
              <At x={s.x} y={s.y} style={{ opacity: st.light }}>
                <div style={{ width: `${5 + st.flare * 7}em`, height: `${5 + st.flare * 7}em`, borderRadius: 9999, background: 'radial-gradient(circle closest-side, rgba(255,246,214,0.55), rgba(255,200,110,0.12) 55%, transparent 100%)' }} />
              </At>
              <At x={s.x} y={s.y} style={{ opacity: st.light }}>
                <div style={{ width: `${0.9 + st.flare * 0.6}em`, height: `${0.9 + st.flare * 0.6}em`, borderRadius: 9999, background: '#fff8e0', boxShadow: '0 0 1.2em 0.3em rgba(255,214,130,0.9)' }} />
              </At>
              {st.born > 0 && st.born < 1 && (
                <At x={s.x} y={s.y} style={{ opacity: (1 - st.born) * 0.7 }}>
                  <div style={{ width: `${2 + st.born * 9}em`, height: `${2 + st.born * 9}em`, borderRadius: 9999, border: '0.1em solid rgba(255,220,150,0.8)' }} />
                </At>
              )}
              <At x={s.x} y={s.y + 3.2} style={{ opacity: st.light * (0.25 + 0.55 * window4(t, s.at + 0.2, s.at + 0.8, s.at + 1.6, s.at + 2.4)) }}>
                <span className="font-display text-gold-200" style={{ fontSize: '1.1em', letterSpacing: '0.3em' }}>{s.n}</span>
              </At>
            </div>
          )
        })}
        {/* the lines that make the shape */}
        <svg viewBox="-40 -22.5 80 45" className="absolute inset-0 h-full w-full" style={{ opacity: lines }}>
          <polyline
            points={[0, 1, 2, 3, 4, 5, 6, 3].map((i) => `${STARS[i].x},${STARS[i].y}`).join(' ')}
            fill="none"
            stroke="rgba(255,226,160,0.55)"
            strokeWidth="0.09"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1 - ease(seg(t, 22, 24.5))}
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {/* "Seven." drawn in gold, as if etched in the air */}
      {seven > 0 && (
        <At x={0} y={-15} style={{ opacity: seven * 0.9 }}>
          <svg viewBox="-12 -14 24 28" style={{ width: '6em', height: '7em', overflow: 'visible', filter: 'drop-shadow(0 0 0.5em rgba(255,200,100,0.8))' }}>
            <path d="M-8 -9 H8 L-3 11" fill="none" stroke="#f1cf86" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="60" strokeDashoffset={60 * (1 - easeOut(SEVEN_DRAW))} />
          </svg>
        </At>
      )}

      {/* what the world counted */}
      {[
        { w: 'Fragments', a: 40.4 },
        { w: 'Vessels', a: 42.1 },
        { w: 'Victories', a: 43.8 },
      ].map(({ w, a }) => {
        const o = word(a, a + 0.5, a + 1.3, a + 1.8)
        return o > 0.01 ? (
          <At key={w} y={17} style={{ opacity: o }}>
            <p className="font-display uppercase text-parch-100" style={{ fontSize: '2.4em', letterSpacing: '0.45em', textShadow: '0 0 1em rgba(255,200,110,0.5)' }}>
              Seven {w}
            </p>
          </At>
        ) : null
      })}

      {/* the heartbeat that ends it: one dull flash of red at the edges, then black */}
      <div className="pointer-events-none absolute inset-0" style={{ opacity: Math.max(0, 1 - Math.abs(t - 53.45) / 0.35) * 0.35, background: 'radial-gradient(ellipse at 50% 50%, transparent 50%, rgba(120,10,20,0.9) 100%)' }} />
      <div className="absolute inset-0 bg-black" style={{ opacity: ease(seg(t, 53.3, 53.8)) }} />
      <div className="absolute inset-0 bg-black" style={{ opacity: 1 - ease(seg(t, 0.3, 1.8)) }} />
    </div>
  )
}
