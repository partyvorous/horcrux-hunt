import { Banner, DarkMark, DeathEater, Person } from './art'
import { At, Fades, Mist, ROMAN, Room, TEAMS, TEAM_COLORS, at, goldText, mk, sceneSeconds, teamX } from './common'
import { ease, lerp, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 4, "The Enemy Within". Seven teams of six stand under their banners in dim light. Voldemort's
 * trace arrives first: green fog, the Dark Mark in the sky, two red eyes in the dark. Then, in every
 * team, there are Death Eaters (a different number in each, never said aloud) who show their masks...
 * and go back to looking like everyone else.
 * The scene ends with warm light returning: the hosts will give the rules; trust is up to the teams.
 *
 * Voice cues come from cues.json: tell | loyalty | everyteam | notknow | hosts
 */
export const SCENE4_SECONDS = sceneSeconds(4)

const TEAM_X = (k: number) => teamX(k)
const SLOT = (j: number) => ({ dx: (j % 2 === 0 ? -1 : 1) * (TEAMS === 8 ? 2.0 : 2.3), y: 3 + Math.floor(j / 2) * 6 })
const rr = rng(66)
// Death Eaters in every team, but not the same number in each: the film never says how many
const COUNT = [1, 2, 2, 1, 3, 2, 1, 2].slice(0, TEAMS)
const DE = COUNT.map((n) => {
  const slots = [0, 1, 2, 3, 4, 5]
  const chosen: number[] = []
  for (let i = 0; i < n; i++) chosen.push(slots.splice(Math.floor(rr() * slots.length), 1)[0])
  return chosen
})

export function Scene4({ t }: { t: number }) {
  const people = ease(seg(t, 1.2, 3.4))
  const dark = ease(seg(t, at('loyalty') - 0.2, at('loyalty') + 3)) * (1 - ease(seg(t, at('hosts') + 0.4, at('hosts') + 3)))
  const fog = ease(seg(t, at('loyalty') + 0.5, at('loyalty') + 4)) * (1 - 0.85 * ease(seg(t, at('hosts') + 0.8, at('hosts') + 4)))
  const mark = window4(t, at('loyalty') + 1.6, at('loyalty') + 3.4, at('hosts') - 0.4, at('hosts') + 1.4)
  const eyes = window4(t, at('loyalty') + 3.0, at('loyalty') + 4.6, at('notknow') + 2, at('notknow') + 4.6)
  const lamp = 1 - 0.6 * ease(seg(t, at('tell') + 0.2, at('tell') + 2.4)) // candles gutter at "something I must tell you"
  const warm = ease(seg(t, at('hosts') + 0.5, at('hosts') + 3.5))
  // "...those who still serve him": one mask per team flickers on. "Death Eaters": the big mask. "Each team has
  // Death Eaters": all of them show, then hide again, pulsing green on "smiling", "helping" and "waiting".
  const bigMask = window4(t, mk('everyteam', 'death') - 0.3, mk('everyteam', 'death') + 0.7, mk('everyteam', 'hiding') + 1.2, mk('everyteam', 'hiding') + 2.6)
  const first = (k: number) => window4(t, mk('everyteam', 'serve') - 0.4 + k * 0.2, mk('everyteam', 'serve') + 0.3 + k * 0.2, mk('everyteam', 'death') - 0.6, mk('everyteam', 'death') + 0.2)
  const all = (k: number) => window4(t, mk('everyteam', 'each') + 0.1 + k * 0.12, mk('everyteam', 'each') + 0.9 + k * 0.12, mk('everyteam', 'smiling') - 0.3, mk('everyteam', 'smiling') + 0.4)
  const pulse = (idx: number) => Math.max(0, 1 - Math.abs(t - [mk('everyteam', 'smiling'), mk('everyteam', 'helping'), mk('everyteam', 'waiting')][Math.min(idx, 2)] - 0.2) / 0.9)
  const question = ease(seg(t, at('notknow') + 0.2, at('notknow') + 1.4)) * (1 - ease(seg(t, at('hosts') - 0.4, at('hosts') + 0.8)))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={0.9 * lamp + 0.1} tint={dark > 0.05 ? '20,60,50' : '30,42,86'} dust={26} seed={12} cy={50} />
      {/* warm light returning for the hosts */}
      <div className="absolute inset-0" style={{ opacity: warm * 0.8, background: 'radial-gradient(ellipse at 50% 100%, rgba(255,196,110,0.38), rgba(255,170,90,0.1) 45%, transparent 75%)' }} />

      {/* the Dark Mark in the sky, and two red eyes in the dark behind it */}
      <At y={-15} style={{ opacity: eyes * 0.7 }}>
        <svg viewBox="-30 -6 60 12" style={{ width: '60em', height: '12em', overflow: 'visible', filter: 'drop-shadow(0 0 0.7em #ff1f35)' }}>
          <path d="M-24 0 Q-14 -5 -4 0 Q-14 3 -24 0Z M24 0 Q14 -5 4 0 Q14 3 24 0Z" fill="#ff3340" />
          <path d="M-14 -3.4 V3.4 M14 -3.4 V3.4" stroke="#14020a" strokeWidth="0.9" />
        </svg>
      </At>
      <At y={-15.5} style={{ opacity: mark }}>
        <DarkMark t={t} glow={0.9 + 0.5 * ease(seg(t, at('notknow') + 1.5, at('notknow') + 3))} style={{ width: '11em', height: '12.1em' }} />
      </At>

      {/* seven teams of six */}
      {TEAM_COLORS.slice(0, TEAMS).map((color, k) => (
        <div key={color}>
          <At x={TEAM_X(k)} y={-5.8} style={{ opacity: people * (0.9 - dark * 0.35 + warm * 0.4) }}>
            <Banner color={color} label={ROMAN[k]} style={{ width: '4em', height: 'auto', display: 'block' }} />
          </At>
          {Array.from({ length: 6 }, (_, j) => {
            const s = SLOT(j)
            const idx = DE[k].indexOf(j) // -1: an ordinary member
            const bad = idx >= 0
            const m = bad ? Math.max(idx === 0 ? first(k) : 0, all(k)) : 0
            const glow = bad ? Math.max(m, pulse(idx)) : 0
            const sway = Math.sin(t * 0.9 + k * 1.3 + j) * 0.12
            return (
              <At key={j} x={TEAM_X(k) + s.dx} y={s.y + sway} style={{ opacity: people * lerp(0.92, 0.55, dark) }}>
                <div style={{ filter: glow > 0.02 ? `drop-shadow(0 0 ${0.3 + glow * 0.9}em rgba(70,255,150,${0.3 + glow * 0.6}))` : undefined }}>
                  <Person color={color} mask={m} style={{ width: TEAMS === 8 ? '3.3em' : '3.6em', height: 'auto', display: 'block' }} />
                </div>
              </At>
            )
          })}
        </div>
      ))}

      {/* "Death Eaters": one mask, large, in the middle of the dark */}
      <At y={2} style={{ opacity: bigMask * 0.95, transform: `translate(-50%, -50%) scale(${1 + bigMask * 0.04})`, filter: 'drop-shadow(0 0 1.4em rgba(70,255,150,0.45))' }}>
        <DeathEater eye={0.9} style={{ height: '34em', width: 'auto', display: 'block' }} />
      </At>

      {/* "You will not know who": one question over each team */}
      {Array.from({ length: TEAMS }, (_, k) => (
        <At key={k} x={TEAM_X(k)} y={20.3} style={{ opacity: question * 0.8 }}>
          <p style={{ ...goldText('3.2em', '0'), color: '#7dffb0', textShadow: '0 0 0.6em rgba(61,255,138,0.6)' }}>?</p>
        </At>
      ))}

      <Mist t={t} amount={fog} height={26} seed={4} />
      <Fades t={t} seconds={SCENE4_SECONDS} inFor={1.4} outFor={1.4} />
    </div>
  )
}
