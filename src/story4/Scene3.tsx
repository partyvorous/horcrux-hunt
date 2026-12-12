import { Harry, Person } from '../story3/art'
import { At, Fades, Mist, Room, goldText, mk, sceneSeconds } from './common'
import { ease, easeOut, lerp, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 3, "The Reveal". One empty ring in the dark: a Horcrux he never meant to make. It breathes (a heartbeat),
 * it walks among them (a crowd, one figure glowing)... and then, on his name, the round glasses catch the light,
 * the scar flares, and Harry Potter stands where the ring was.
 *
 * Voice cues come from cues.json: one | walks | harry
 */
export const SCENE3_SECONDS = sceneSeconds(3)

const BEATS = [0, 1.05, 2.2] // three heartbeats after "It breathes."

export function Scene3({ t }: { t: number }) {
  const r = rng(3)
  const crowd = Array.from({ length: 14 }, (_, i) => ({ x: -36 + i * 5.6 + r() * 2, sp: 0.4 + r() * 0.5, ph: r() * 6 }))
  const ring = ease(seg(t, mk('one', 'more') - 0.2, mk('one', 'more') + 2.2))
  const green = ease(seg(t, mk('one', 'never') - 0.2, mk('one', 'never') + 1.5))
  const beats = BEATS.map((b) => seg(t, mk('walks', 'breathes') + b, mk('walks', 'breathes') + b + 1.1))
  const people = window4(t, mk('walks', 'walks') - 0.3, mk('walks', 'walks') + 1.4, mk('harry', 'harry') - 0.4, mk('harry', 'harry') + 0.3)
  const shadow = ease(seg(t, mk('walks', 'walks') + 0.4, mk('harry', 'harry'))) * 0.4
  const flash = Math.max(0, 1 - Math.abs(t - (mk('harry', 'potter') + 0.1)) / 0.7)
  const glasses = ease(seg(t, mk('harry', 'harry') + 0.1, mk('harry', 'harry') + 1.0))
  const scar = ease(seg(t, mk('harry', 'potter') - 0.1, mk('harry', 'potter') + 0.6))
  const portrait = ease(seg(t, mk('harry', 'harry') - 0.2, mk('harry', 'harry') + 0.9)) * 0.95
  const name = ease(seg(t, mk('harry', 'potter') + 0.8, mk('harry', 'potter') + 2))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={1 - portrait * 0.3} tint="40,60,52" dust={26} seed={73} cy={46} />

      {/* the empty ring: a Horcrux he never meant to make */}
      <At y={-1} style={{ opacity: ring * (1 - portrait) }}>
        <svg viewBox="-12 -12 24 24" style={{ width: '24em', height: '24em', overflow: 'visible', filter: `drop-shadow(0 0 0.5em ${green > 0.5 ? '#3dff8a' : '#ffd98c'})` }}>
          <circle r="10" fill="none" stroke={green > 0.5 ? '#6dff9f' : '#f1cf86'} strokeWidth="0.22" strokeDasharray="1.2 0.7" style={{ transform: `rotate(${t * 12}deg)` }} />
          <circle r="8.6" fill="none" stroke={green > 0.5 ? '#6dff9f' : '#f1cf86'} strokeWidth="0.1" opacity="0.6" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - ring} />
        </svg>
      </At>
      {/* "It breathes": three slow heartbeats, rings rolling out of the empty centre */}
      {beats.map((b, n) =>
        b > 0 && b < 1 ? (
          <At key={n} y={-1} style={{ opacity: (1 - b) * 0.7 }}>
            <div style={{ width: `${8 + b * 40}em`, height: `${8 + b * 40}em`, borderRadius: 9999, border: '0.14em solid #ff4a5a', boxShadow: '0 0 1.4em rgba(255,60,80,0.5)' }} />
          </At>
        ) : null,
      )}

      {/* "It walks among you": ordinary people drifting past, one of them glowing */}
      {crowd.map((c, i) => {
        const x = ((c.x + 40 + t * c.sp * 1.6) % 90) - 45
        const lit = i === 6 ? 1 : 0
        return (
          <At key={i} x={x} y={13 + Math.sin(t * 1.4 + c.ph) * 0.3 + (i % 3) * 1.8} style={{ opacity: people * (0.5 + 0.5 * lit) }}>
            <Person color={lit ? '#ffe9b0' : '#4a557a'} harry={0} style={{ width: '4.4em', height: 'auto', display: 'block' }} />
          </At>
        )
      })}

      {/* his shadow before the reveal, then the portrait itself */}
      <At y={2.2} style={{ opacity: shadow * (1 - portrait) }}>
        <Harry glasses={0} scar={0} t={t} style={{ height: '38em', width: 'auto', display: 'block', filter: 'brightness(0.4)' }} />
      </At>
      <At y={2.2} style={{ opacity: portrait, transform: `translate(-50%, -50%) scale(${lerp(0.94, 1, easeOut(seg(t, mk('harry', 'harry'), mk('harry', 'harry') + 3)))})` }}>
        <Harry glasses={glasses} scar={scar} t={t} style={{ height: '38em', width: 'auto', display: 'block' }} />
      </At>

      {/* the scar flares: a red-gold flash and a ring that sweeps the room */}
      <div className="absolute inset-0" style={{ opacity: flash * 0.55, background: 'radial-gradient(ellipse at 50% 38%, rgba(255,150,90,0.95), rgba(255,60,50,0.4) 35%, transparent 70%)' }} />
      {flash > 0 && (
        <At y={-5} style={{ opacity: flash }}>
          <div style={{ width: `${6 + (1 - flash) * 90}em`, height: `${6 + (1 - flash) * 90}em`, borderRadius: 9999, border: '0.2em solid #ffb59a', boxShadow: '0 0 2em rgba(255,100,80,0.7)' }} />
        </At>
      )}
      <At y={19.5} style={{ opacity: name }}>
        <p style={{ ...goldText('3.2em', '0.7em'), paddingLeft: '0.7em' }}>Harry Potter</p>
      </At>

      <Mist t={t} amount={0.4} height={20} seed={5} />
      <Fades t={t} seconds={SCENE3_SECONDS} inFor={1.4} outFor={1.2} />
    </div>
  )
}
