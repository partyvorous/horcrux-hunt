import { Pensieve, Voldemort } from './art'
import { At, Emblem, Fades, FRAGMENTS, Mist, Room, TEAMS, at, goldText, mk, sceneSeconds } from './common'
import { VESSELS, ease, easeOut, lerp, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 2, "The Last Contingency". Snape's Pensieve: a silver memory of Voldemort at a dark altar with
 * the seven Anchor Horcruxes in a ring above him. Each one cracks into seven Fragments, the Fragments
 * scatter, and then they settle into a clean grid: seven Anchors by seven Fragments, forty-nine.
 *
 * Voice cues come from cues.json: foolish | prepared | split | fortynine
 */
export const SCENE2_SECONDS = sceneSeconds(2)

const DIVE_AT = at('foolish') + 2.6 // the camera falls into the basin
const MEMORY_AT = DIVE_AT + 1.8
const ARC = (i: number) => ({ x: (i - 3) * 8.6, y: -4 - 11 * Math.cos(((i - 3) / 3) * 0.9) })
const CRACK_AT = (i: number) => mk('split', 'split') + i * 0.5
const SEVEN_AT = at('fortynine') // "Seven Anchors."
const FRAGS_AT = mk('fortynine', 'fragments') - 0.1 // "Seven Fragments each."
const GRID = (i: number, k: number) => ({ x: -26 + k * (38.4 / (TEAMS - 1)), y: -15 + i * 5 })
const ROW_X = -36

function Flame({ x, y, t, amount, seed }: { x: number; y: number; t: number; amount: number; seed: number }) {
  const f = 0.8 + 0.2 * Math.sin(t * 9 + seed) * Math.sin(t * 5.3 + seed * 2)
  return (
    <>
      <At x={x} y={y} style={{ opacity: amount * 0.8 }}>
        <div style={{ width: '13em', height: '13em', borderRadius: 9999, background: 'radial-gradient(circle closest-side, rgba(70,255,150,0.3), transparent)', transform: `scale(${f})` }} />
      </At>
      <At x={x} y={y} style={{ opacity: amount, transform: `translate(-50%, -50%) scale(${f}) skewX(${Math.sin(t * 6 + seed) * 4}deg)` }}>
        <div style={{ width: '1.3em', height: '3.2em', borderRadius: '50% 50% 50% 50% / 62% 62% 38% 38%', background: 'radial-gradient(ellipse at 50% 70%, #eaffef 0%, #5dff9a 45%, rgba(20,160,80,0) 100%)', boxShadow: '0 0 2em 0.4em rgba(70,255,150,0.5)' }} />
      </At>
    </>
  )
}

export function Scene2({ t }: { t: number }) {
  const r = rng(49)
  // where each of the 49 fragments drifts to after it breaks free
  const far = Array.from({ length: FRAGMENTS }, () => ({ x: (r() - 0.5) * 74, y: (r() - 0.5) * 36, a: r() * 6.28, sp: 0.2 + r() * 0.4 }))

  const basin = ease(seg(t, 0.4, 2.4)) * (1 - ease(seg(t, DIVE_AT + 1.2, DIVE_AT + 2.2)))
  const dive = ease(seg(t, DIVE_AT, DIVE_AT + 1.6))
  const memory = ease(seg(t, MEMORY_AT, MEMORY_AT + 1.4)) * (1 - ease(seg(t, mk('split', 'split') + 4.6, mk('split', 'split') + 6)))
  const lord = memory * (1 - ease(seg(t, mk('split', 'split') + 3.4, mk('split', 'split') + 5.2)))
  const raise = ease(seg(t, mk('prepared', 'knew') + 0.4, mk('prepared', 'knew') + 3.4))
  const grid = ease(seg(t, SEVEN_AT - 0.4, SEVEN_AT + 0.6))
  const count = window4(t, mk('fortynine', 'n49') + 0.1, mk('fortynine', 'n49') + 1.0, SCENE2_SECONDS, SCENE2_SECONDS + 1)
  const waiting = ease(seg(t, mk('fortynine', 'waiting') - 2.2, mk('fortynine', 'waiting') + 0.4))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={1 - memory * 0.4} tint="30,42,86" />

      {/* the basin, and the dive into it */}
      {basin > 0.002 && (
        <>
          <At y={9 + dive * 8} style={{ opacity: basin, transform: `translate(-50%, -50%) scale(${1 + dive * 2.4})` }}>
            <Pensieve t={t} glow={0.6 + dive} style={{ width: '46em', height: 'auto' }} />
          </At>
          {/* memory rising out of the basin as silver threads */}
          {[0, 1, 2, 3, 4].map((k) => {
            const p = (t * 0.18 + k / 5) % 1
            return (
              <At key={k} x={(k - 2) * 4 + Math.sin(t * 0.7 + k) * 1.5} y={5 - p * 16} style={{ opacity: basin * (1 - p) * 0.6 }}>
                <div style={{ width: '0.3em', height: `${3 + p * 4}em`, borderRadius: 9999, background: 'linear-gradient(transparent, rgba(220,235,255,0.9), transparent)', filter: 'blur(0.08em)' }} />
              </At>
            )
          })}
        </>
      )}
      <div className="absolute inset-0 bg-[#dbe8ff]" style={{ opacity: Math.max(0, 1 - Math.abs(t - (DIVE_AT + 1.3)) / 0.9) * 0.85 }} />

      {/* the memory: silver at the edges, a dark altar, green torches, and Voldemort */}
      {memory > 0.002 && (
        <>
          <div className="absolute inset-0" style={{ opacity: memory, background: 'radial-gradient(ellipse at 50% 50%, transparent 52%, rgba(170,195,255,0.22) 100%)' }} />
          <At y={19} style={{ opacity: memory }}>
            <div style={{ width: '54em', height: '5em', background: 'linear-gradient(#232838, #0b0d16)', borderTop: '0.12em solid #4a5478', borderRadius: '0.4em 0.4em 0 0', boxShadow: '0 -1em 4em rgba(70,255,150,0.12)' }} />
          </At>
          <Flame x={-24} y={13} t={t} amount={memory} seed={1} />
          <Flame x={24} y={13} t={t} amount={memory} seed={2} />
          <At y={5.5} style={{ opacity: lord, filter: `drop-shadow(0 0 ${1 + raise * 2}em rgba(255,50,70,${0.25 + raise * 0.3}))` }}>
            <Voldemort raise={raise} t={t} style={{ height: '26em', width: 'auto', display: 'block' }} />
          </At>
          {/* the seven Anchors, called out one by one */}
          {VESSELS.map((_, i) => {
            const born = ease(seg(t, mk('prepared', 'destroy') - 0.8 + i * 0.4, mk('prepared', 'destroy') + 0.1 + i * 0.4))
            const crack = CRACK_AT(i)
            const flare = Math.max(0, 1 - Math.abs(t - (crack + 0.1)) / 0.4)
            const gone = ease(seg(t, crack + 0.05, crack + 0.35))
            const o = born * (1 - gone)
            if (o < 0.003) return null
            const p = ARC(i)
            return (
              <div key={i}>
                <At x={p.x} y={p.y + Math.sin(t * 1.4 + i) * 0.35} style={{ opacity: o }}>
                  <Emblem i={i} size={5.6} glow={1 + flare * 3} />
                </At>
                <At x={p.x} y={p.y} style={{ opacity: born * (1 - gone) * 0.5 }}>
                  <div style={{ width: '9em', height: '9em', borderRadius: 9999, background: `radial-gradient(circle closest-side, ${VESSELS[i].color}55, transparent)` }} />
                </At>
              </div>
            )
          })}
        </>
      )}

      {/* forty-nine fragments: burst from their Anchor, scatter, then settle into rows of seven */}
      {VESSELS.flatMap((v, i) =>
        Array.from({ length: TEAMS }, (_, k) => {
          const n = i * TEAMS + k
          const from = ARC(i)
          const crack = CRACK_AT(i)
          const burst = easeOut(seg(t, crack, crack + 1.6 + k * 0.08))
          const f = far[n]
          const drift = { x: f.x + Math.sin(t * f.sp + f.a) * 1.4, y: f.y + Math.cos(t * f.sp * 0.8 + f.a) * 1.2 }
          const g = GRID(i, k)
          const settle = easeOut(seg(t, FRAGS_AT + 0.3 + i * 0.12 + k * 0.1, FRAGS_AT + 2.2 + i * 0.12 + k * 0.1))
          const born = t >= crack
          if (!born) return null
          const px = lerp(lerp(from.x, drift.x, burst), g.x, settle)
          const py = lerp(lerp(from.y, drift.y, burst), g.y, settle)
          const breath = 0.8 + 0.2 * Math.sin(t * 1.5 + n * 0.7)
          const size = lerp(0.8, 1.3, settle)
          const o = window4(t, crack, crack + 0.2, SCENE2_SECONDS - 1, SCENE2_SECONDS) * lerp(0.9, breath + waiting * 0.2, settle)
          return (
            <At key={n} x={px} y={py} style={{ opacity: o }}>
              <div style={{ width: `${size}em`, height: `${size}em`, borderRadius: 9999, background: '#fff', boxShadow: `0 0 ${0.9 + settle * 0.5}em 0.25em ${v.color}, 0 0 2.4em 0.5em ${v.color}55` }} />
            </At>
          )
        }),
      )}

      {/* the grid's labels: seven Anchors down the side, "7 x 7" and the number */}
      {VESSELS.map((v, i) => {
        const o = ease(seg(t, SEVEN_AT + 0.6 + i * 0.16, SEVEN_AT + 1.4 + i * 0.16)) * grid
        return (
          <At key={v.name} x={ROW_X} y={-15 + i * 5} style={{ opacity: o * (1 - ease(seg(t, SCENE2_SECONDS - 1, SCENE2_SECONDS))) }}>
            <div className="flex items-center gap-[1.2em]">
              <Emblem i={i} size={3.1} glow={0.8} />
            </div>
          </At>
        )
      })}
      <At x={28} y={-4} style={{ opacity: count }}>
        <p style={{ ...goldText('15em', '0.05em'), textShadow: '0 0 0.25em rgba(255,214,140,0.7), 0 0 0.9em rgba(255,180,90,0.45)', lineHeight: 1, fontWeight: 600 }}>{FRAGMENTS}</p>
      </At>
      <At x={28} y={8.5} style={{ opacity: count * 0.9 }}>
        <p style={goldText('1.5em', '0.55em')}>Fragments</p>
      </At>
      <At x={28} y={12} style={{ opacity: count * 0.7 }}>
        <p style={goldText('1.15em', '0.4em')}>{TEAMS === 8 ? 'Seven × Eight' : 'Seven × Seven'}</p>
      </At>

      {/* "waiting": the fog of his name creeps in under the grid */}
      <Mist t={t} amount={waiting * 0.8} height={24} seed={11} />
      <Fades t={t} seconds={SCENE2_SECONDS} inFor={1.4} outFor={1.2} />
    </div>
  )
}
