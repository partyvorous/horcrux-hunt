import { Voldemort } from '../story3/art'
import { At, Emblem, Fades, Mist, Room, mk, sceneSeconds } from './common'
import { VESSELS, ease, easeOut, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 2, "What Remains". He felt every Anchor break: seven emblems appear above him and shatter, and the
 * Fragments are torn out of his silhouette like light. And yet he endures: a single point of light burns in his
 * chest, and the seven empty vessels around it show that it was never hidden in any of them.
 *
 * Voice cues come from cues.json: felt | yet
 */
export const SCENE2_SECONDS = sceneSeconds(2)

const ARC = (i: number) => ({ x: (i - 3) * 8.6, y: -4 - 11 * Math.cos(((i - 3) / 3) * 0.9) })
const SHATTER = (i: number) => mk('felt', 'felt') + i * 0.12

export function Scene2({ t }: { t: number }) {
  const r = rng(17)
  const shards = Array.from({ length: 56 }, () => ({ a: r() * Math.PI * 2, d: 8 + r() * 26, s: 0.5 + r() * 1.2, ph: r() }))
  const lord = ease(seg(t, 0.6, 3))
  const hit = Math.max(0, 1 - Math.abs(t - (mk('felt', 'felt') + 0.1)) / 0.5) // he flinches as the Anchors break
  const torn = seg(t, mk('felt', 'fragment'), mk('felt', 'torn') + 3.5)
  const stand = ease(seg(t, mk('yet', 'endure') - 0.3, mk('yet', 'endure') + 1.0))
  const core = window4(t, mk('yet', 'last') - 0.2, mk('yet', 'last') + 1.0, SCENE2_SECONDS - 1.2, SCENE2_SECONDS - 0.2)
  const vessels = window4(t, mk('yet', 'vessel') - 0.2, mk('yet', 'vessel') + 0.9, SCENE2_SECONDS - 3, SCENE2_SECONDS - 1.5)
  const shake = (hit * 0.6 + (1 - stand) * 0.0) * Math.sin(t * 60)

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={lord} tint="40,22,40" dust={26} seed={61} cy={52} />
      <div className="absolute inset-0" style={{ opacity: hit * 0.4, background: 'radial-gradient(ellipse at 50% 50%, rgba(255,60,70,0.55), transparent 65%)' }} />

      <At y={6} style={{ opacity: lord, transform: `translate(calc(-50% + ${shake}em), -50%)`, filter: `drop-shadow(0 0 ${1 + stand * 2.4}em rgba(255,50,70,${0.2 + stand * 0.35}))` }}>
        <Voldemort raise={0.2 + stand * 0.5} t={t} style={{ height: '34em', width: 'auto', display: 'block' }} />
      </At>

      {/* the Anchors he felt break */}
      {VESSELS.map((v, i) => {
        const born = ease(seg(t, mk('felt', 'destroyed') + 0.1 + i * 0.28, mk('felt', 'destroyed') + 0.9 + i * 0.28))
        const gone = ease(seg(t, SHATTER(i), SHATTER(i) + 0.3))
        const flare = Math.max(0, 1 - Math.abs(t - (SHATTER(i) + 0.08)) / 0.35)
        const o = born * (1 - gone)
        if (o < 0.004 && flare <= 0) return null
        const p = ARC(i)
        return (
          <div key={i}>
            <At x={p.x} y={p.y - 3} style={{ opacity: o }}>
              <Emblem i={i} size={5.2} glow={0.9 + flare * 3} />
            </At>
            {flare > 0 && (
              <At x={p.x} y={p.y - 3} style={{ opacity: flare }}>
                <div style={{ width: `${3 + (1 - flare) * 10}em`, height: `${3 + (1 - flare) * 10}em`, borderRadius: 9999, border: `0.12em solid ${v.color}` }} />
              </At>
            )}
          </div>
        )
      })}

      {/* Fragments torn out of his soul: light streaming from his chest */}
      {torn > 0 &&
        shards.map((s, n) => {
          const p = easeOut(seg(torn, s.ph * 0.4, s.ph * 0.4 + 0.6))
          const o = (1 - seg(torn, 0.55 + s.ph * 0.3, 1)) * Math.min(1, p * 6)
          if (o <= 0.01) return null
          return (
            <At key={n} x={Math.cos(s.a) * s.d * p} y={4 + Math.sin(s.a) * s.d * 0.6 * p} style={{ opacity: o }}>
              <div style={{ width: `${s.s}em`, height: `${s.s}em`, borderRadius: 9999, background: '#e8ffee', boxShadow: '0 0 0.9em 0.2em #3dff8a, 0 0 2em 0.4em rgba(61,255,138,0.4)' }} />
            </At>
          )
        })}

      {/* "the last piece of me": one point of light in his chest, and seven vessels it was never in */}
      {core > 0.003 && (
        <>
          <At y={3.2} style={{ opacity: core }}>
            <div style={{ width: `${1.6 + 0.3 * Math.sin(t * 5)}em`, height: `${1.6 + 0.3 * Math.sin(t * 5)}em`, borderRadius: 9999, background: '#fff', boxShadow: '0 0 1.4em 0.5em #ff4a5a, 0 0 4em 1.2em rgba(255,60,80,0.5)' }} />
          </At>
          <At y={3.2} style={{ opacity: core * 0.5 }}>
            <div style={{ width: `${6 + ((t * 2) % 2) * 6}em`, height: `${6 + ((t * 2) % 2) * 6}em`, borderRadius: 9999, border: '0.1em solid #ff6a78', opacity: 1 - ((t * 2) % 2) / 2 }} />
          </At>
        </>
      )}
      {VESSELS.map((v, i) => {
        const p = ARC(i)
        return (
          <At key={i} x={p.x * 1.15} y={p.y - 3} style={{ opacity: vessels * 0.6 }}>
            <div style={{ width: '5.6em', height: '5.6em', borderRadius: 9999, border: `0.12em dashed ${v.color}`, boxShadow: `0 0 1em ${v.color}55` }} />
          </At>
        )
      })}

      <Mist t={t} amount={0.35} height={20} seed={19} />
      <Fades t={t} seconds={SCENE2_SECONDS} inFor={1.4} outFor={1.2} />
    </div>
  )
}
