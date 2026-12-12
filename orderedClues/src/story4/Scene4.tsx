import { Banner, DarkMark, Person } from '../story3/art'
import { At, Fades, Mist, ROMAN, Room, TEAMS, TEAM_COLORS, goldText, mk, sceneSeconds, teamX } from './common'
import { ease, easeIn, lerp, rng, seg } from '../story/helpers'

/**
 * Scene 4, "The Sacrifice". Every team stands under its banner. In each, one figure becomes Harry Potter
 * (round glasses, the scar), rises in a green beam toward the Dark Mark and is given to him. What is left in
 * their place is an empty outline: they will not stand among the winners, even if their team does.
 *
 * Voice cues come from cues.json: every | sacrifice | winners
 */
export const SCENE4_SECONDS = sceneSeconds(4)

const SLOT = (j: number) => ({ dx: (j % 2 === 0 ? -1 : 1) * (TEAMS === 8 ? 2.0 : 2.3), y: 4 + Math.floor(j / 2) * 6 })
const rr = rng(88)
const CHOSEN = Array.from({ length: 8 }, () => Math.floor(rr() * 6)) // who each team gives up (a different seat in each)
const MARK_Y = -17

export function Scene4({ t }: { t: number }) {
  const people = ease(seg(t, 0.5, 3))
  const mark = ease(seg(t, mk('sacrifice', 'sacrifice') - 0.4, mk('sacrifice', 'sacrifice') + 1.2)) * (1 - ease(seg(t, mk('winners', 'give') + 1.2, mk('winners', 'give') + 2.6)))
  const dark = ease(seg(t, mk('sacrifice', 'sacrifice'), mk('sacrifice', 'sacrifice') + 2))
  const become = (k: number) => ease(seg(t, mk('every', 'become') + 0.1 + k * 0.18, mk('every', 'become') + 0.9 + k * 0.18))
  const rise = (k: number) => ease(seg(t, mk('sacrifice', 'harrypotter') - 0.2 + k * 0.12, mk('sacrifice', 'harrypotter') + 2.4 + k * 0.12))
  const given = (k: number) => ease(seg(t, mk('winners', 'give') + k * 0.1, mk('winners', 'give') + 1.1 + k * 0.1))
  const complete = (k: number) => Math.max(0, 1 - Math.abs(t - (mk('sacrifice', 'complete') + 0.2 + k * 0.12)) / 0.7)
  const winners = ease(seg(t, mk('winners', 'winners') - 0.3, mk('winners', 'winners') + 1.4))
  const pulse = Math.max(0, Math.sin((t - mk('winners', 'even')) * 4)) * ease(seg(t, mk('winners', 'even') - 0.2, mk('winners', 'even') + 0.4))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={1 - dark * 0.3} tint={dark > 0.3 ? '24,58,52' : '30,42,86'} dust={26} seed={92} cy={50} />

      <At y={MARK_Y} style={{ opacity: mark }}>
        <DarkMark t={t} glow={1.1} style={{ width: '12em', height: '13.2em' }} />
      </At>

      {/* "never stand among the winners": a gold light over every team, except in the places they gave up */}
      <At y={-11.2} style={{ opacity: winners * 0.9 }}>
        <div style={{ width: `${lerp(0, 74, winners)}em`, height: '0.12em', background: 'linear-gradient(90deg, transparent, #ffd98c, #fff4d2, #ffd98c, transparent)', boxShadow: '0 0 1.2em 0.2em rgba(255,200,110,0.5)' }} />
      </At>
      <At y={-12.8} style={{ opacity: winners * 0.8 }}>
        <p style={goldText('1.1em', '0.8em')}>The Winners</p>
      </At>

      {TEAM_COLORS.slice(0, TEAMS).map((color, k) => (
        <div key={color}>
          <At x={teamX(k)} y={-5.8} style={{ opacity: people * 0.95 }}>
            <Banner color={color} label={ROMAN[k]} style={{ width: '4em', height: 'auto', display: 'block' }} />
          </At>
          {complete(k) > 0 && (
            <At x={teamX(k)} y={-5.8} style={{ opacity: complete(k) }}>
              <div style={{ width: `${5 + (1 - complete(k)) * 8}em`, height: `${5 + (1 - complete(k)) * 8}em`, borderRadius: 9999, border: '0.14em solid #ffe9b0', boxShadow: '0 0 1.4em rgba(255,210,130,0.7)' }} />
            </At>
          )}
          {Array.from({ length: 6 }, (_, j) => {
            const s = SLOT(j)
            const x = teamX(k) + s.dx
            const chosen = CHOSEN[k] === j
            if (!chosen) {
              return (
                <At key={j} x={x} y={s.y} style={{ opacity: people * 0.9 }}>
                  <Person color={color} style={{ width: TEAMS === 8 ? '3.3em' : '3.6em', height: 'auto', display: 'block' }} />
                </At>
              )
            }
            const up = rise(k)
            const gone = given(k)
            const hereOpacity = people * (1 - gone)
            return (
              <div key={j}>
                {/* the one who becomes Harry, lifts in a green beam toward the mark, and is given */}
                {up > 0.01 && gone < 0.99 && (
                  <At x={x} y={(s.y + lerp(s.y, s.y - 14, easeIn(up))) / 2} style={{ opacity: Math.min(1, up * 4) * 0.6 * (1 - gone) }}>
                    <div style={{ width: '0.3em', height: `${Math.max(0.1, s.y - lerp(s.y, s.y - 14, easeIn(up)))}em`, background: 'linear-gradient(transparent, rgba(80,255,150,0.85))', filter: 'blur(0.12em)' }} />
                  </At>
                )}
                <At x={x} y={lerp(s.y, s.y - 14, easeIn(up))} style={{ opacity: hereOpacity }}>
                  <div style={{ filter: `drop-shadow(0 0 ${0.3 + become(k) * 1.1}em rgba(255,226,160,${0.2 + become(k) * 0.7}))` }}>
                    <Person color={color} harry={become(k)} style={{ width: TEAMS === 8 ? '3.3em' : '3.6em', height: 'auto', display: 'block' }} />
                  </div>
                </At>
                {/* what they leave behind: an empty place that will not be filled */}
                <At x={x} y={s.y + 0.4} style={{ opacity: gone * 0.85 }}>
                  <div style={{ width: TEAMS === 8 ? '3.1em' : '3.4em', height: '4.2em', borderRadius: '1.6em 1.6em 0.4em 0.4em', border: `0.1em dashed ${pulse > 0 ? '#ff6a6a' : color}`, boxShadow: pulse > 0 ? `0 0 ${pulse * 1.4}em rgba(255,80,80,0.7)` : 'none', opacity: 0.55 + 0.45 * pulse }} />
                </At>
              </div>
            )
          })}
        </div>
      ))}

      <Mist t={t} amount={dark * 0.55} height={24} seed={12} />
      <Fades t={t} seconds={SCENE4_SECONDS} inFor={1.4} outFor={1.4} />
    </div>
  )
}
