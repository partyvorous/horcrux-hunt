import { Castle } from './art'
import { At, Emblem, Fades, Mist, at, goldText, mk, sceneSeconds } from './common'
import { VESSELS, ease, easeOut, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 1, "The War Is Over". Hogwarts at dawn after the battle: seven emblems for the seven
 * destroyed Horcruxes flare and go out, the sky turns gold... and then, on "touching", the dawn
 * goes cold, a thin green fog crawls over the grounds and a serpent's shadow slides over the castle.
 *
 * Voice cues come from cues.json: so | dead | sleeps | touching
 */
export const SCENE1_SECONDS = sceneSeconds(1)

const OUT_AT = (i: number) => mk('dead', 'destroyed') - 0.1 + i * 0.2 // each emblem goes out, in the order they were made

export function Scene1({ t }: { t: number }) {
  const r = rng(8)
  const stars = Array.from({ length: 70 }, () => ({ x: r() * 100, y: r() * 62, s: 0.1 + r() * 0.22, ph: r() * 6 }))
  const smoke = Array.from({ length: 5 }, (_, i) => ({ x: [-30, -17, -3, 12, 29][i] + (i % 2) * 1.4, ph: i * 1.7 }))

  const night = 1 - ease(seg(t, mk('sleeps', 'sleeps') - 1.6, mk('sleeps', 'sleeps') + 3.4))
  const dawn = ease(seg(t, mk('sleeps', 'sleeps') - 1.2, mk('sleeps', 'sleeps') + 3.8))
  const cold = ease(seg(t, at('touching') - 0.6, at('touching') + 2.4))
  const lit = ease(seg(t, mk('sleeps', 'sleeps') - 1.2, mk('sleeps', 'sleeps') + 2.4)) * (1 - cold * 0.95)
  const caption = window4(t, at('so') + 0.6, at('so') + 1.8, at('dead') - 0.6, at('dead') + 0.4)

  // the serpent's shadow: one long S that is drawn across the castle as it glides
  const slither = seg(t, at('touching') + 0.2, at('touching') + 3.6)
  const snakeOn = Math.min(ease(seg(t, at('touching'), at('touching') + 0.6)), 1 - ease(seg(t, at('touching') + 3.2, at('touching') + 4.0)))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#01030a' }}>
      {/* sky: night, then a pale gold dawn, then a cold green stain */}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, #0b1330 0%, #050a1c 45%, #02040d 100%)', opacity: 1 }} />
      <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(255,190,110,0.85) 0%, rgba(240,150,110,0.5) 20%, rgba(130,110,190,0.28) 44%, rgba(0,0,0,0) 80%)', opacity: dawn * (1 - cold) }} />
      <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(50,230,130,0.34) 0%, rgba(20,110,80,0.16) 34%, rgba(0,0,0,0) 72%)', opacity: cold }} />
      <div className="absolute inset-x-0 bottom-0" style={{ height: '34em', background: 'radial-gradient(ellipse 34em 18em at 50% 100%, rgba(255,214,140,0.7), rgba(255,170,90,0.25) 55%, transparent 100%)', opacity: dawn * (1 - cold) }} />
      {stars.map((s, i) => (
        <span key={i} className="absolute rounded-full" style={{ background: '#fff4d6', left: `${s.x}%`, top: `${s.y}%`, width: `${s.s}em`, height: `${s.s}em`, opacity: night * (0.35 + 0.5 * Math.abs(Math.sin(t * 0.9 + s.ph))) }} />
      ))}

      {/* the castle, rising out of the dark */}
      <div className="absolute left-1/2 -translate-x-1/2" style={{ bottom: '-2em', width: '68em', opacity: ease(seg(t, 0.8, 3.4)) }}>
        <Castle lit={lit} t={t} style={{ width: '100%', height: 'auto', display: 'block' }} />
      </div>
      {/* the grounds: a dark hill that hides the castle's edges */}
      <div className="absolute inset-x-0 bottom-0" style={{ height: '8em', background: 'radial-gradient(ellipse 70em 8em at 50% 100%, #010208 55%, rgba(1,2,8,0) 100%)' }} />
      {/* smoke from the battle, drifting up from the towers */}
      {smoke.map((s, i) => {
        const p = ((t * 0.07 + s.ph / 6) % 1)
        return (
          <div key={i} className="absolute" style={{ left: `calc(50% + ${s.x + Math.sin(t * 0.4 + s.ph) * 1.4}em)`, bottom: `${12 + p * 14}em`, width: `${4 + p * 5}em`, height: `${7 + p * 6}em`, borderRadius: 9999, background: 'radial-gradient(closest-side, rgba(150,150,170,0.32), transparent)', filter: 'blur(0.6em)', opacity: (1 - p) * ease(seg(t, 1.6, 4)) * (1 - cold * 0.6) }} />
        )
      })}

      <At y={-17} style={{ opacity: caption * 0.85 }}>
        <p style={goldText('1.4em', '0.55em')}>After the Battle of Hogwarts</p>
      </At>

      {/* the seven Horcruxes, remembered: they appear, and one by one they go out */}
      {VESSELS.map((_, i) => {
        const born = ease(seg(t, mk('dead', 'horcruxes') - 0.2 + i * 0.1, mk('dead', 'horcruxes') + 0.7 + i * 0.1))
        const out = OUT_AT(i)
        const gone = ease(seg(t, out, out + 0.7))
        const flare = Math.max(0, 1 - Math.abs(t - (out + 0.12)) / 0.32)
        const o = born * (1 - gone)
        if (o < 0.004) return null
        const x = (i - 3) * 8.4
        return (
          <div key={i}>
            <At x={x} y={-9 + Math.sin(i * 1.3 + t * 0.9) * 0.3} style={{ opacity: o }}>
              <Emblem i={i} size={5.2} glow={0.8 + flare * 2.5} />
            </At>
            {flare > 0 && (
              <At x={x} y={-9} style={{ opacity: flare * 0.8 }}>
                <div style={{ width: `${3 + (1 - flare) * 8}em`, height: `${3 + (1 - flare) * 8}em`, borderRadius: 9999, border: `0.1em solid ${VESSELS[i].color}` }} />
              </At>
            )}
          </div>
        )
      })}

      {/* his shadow: a long serpent that slides over the castle, and a cold green fog behind it */}
      <svg viewBox="-40 -22.5 80 45" className="absolute inset-0 h-full w-full" style={{ opacity: snakeOn * 0.9, filter: 'drop-shadow(0 0 0.5px #3dff8a) drop-shadow(0 0 1.1px rgba(61,255,138,0.8))' }}>
        <path
          d="M-46 6 C-34 -4 -26 14 -14 4 C-4 -4 4 14 16 5 C26 -3 34 8 46 -1"
          fill="none"
          stroke="#7dffb0"
          strokeWidth="0.55"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray="0.42 1"
          strokeDashoffset={-easeOut(slither) * 1.5 + 0.42}
        />
      </svg>
      <Mist t={t} amount={cold} height={26} />

      <Fades t={t} seconds={SCENE1_SECONDS} inFor={2.4} outFor={1.4} />
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,0.65) 100%)' }} />
    </div>
  )
}
