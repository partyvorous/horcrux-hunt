import { DarkMark } from '../story3/art'
import { At, Emblem, Fades, Mist, ROMAN, Room, TEAMS, TEAM_COLORS, at, mk, sceneSeconds, teamX } from './common'
import { ease, rng, seg, window4 } from '../story/helpers'
import { Banner } from '../story3/art'

/**
 * Scene 1, "He Returns". Out of green fog: the team banners and, under each, the seven Anchors, some lit
 * (collected) and some dark (not). Then it no longer matters: everything dims, the Dark Mark and two red eyes open.
 *
 * Voice cues come from cues.json: hello | some | matters
 */
export const SCENE1_SECONDS = sceneSeconds(1)

const ROW_Y = (i: number) => 3.2 + i * 2.95
const r = rng(404)
// which Anchors each team collected (a different handful for every team)
const LIT = Array.from({ length: 8 }, () => Array.from({ length: 7 }, () => r() > 0.45))

export function Scene1({ t }: { t: number }) {
  const room = ease(seg(t, 0, 2.5))
  const fog = ease(seg(t, 1, 8)) * 0.55 + ease(seg(t, mk('matters', 'matters') - 0.4, mk('matters', 'matters') + 3)) * 0.4
  const banners = ease(seg(t, 1.6, 4))
  const mark = window4(t, at('hello') + 0.2, at('hello') + 1.6, SCENE1_SECONDS - 0.4, SCENE1_SECONDS)
  const eyes = window4(t, mk('hello', 'far') - 0.6, mk('hello', 'far') + 0.8, SCENE1_SECONDS - 0.4, SCENE1_SECONDS) * (0.35 + 0.65 * ease(seg(t, mk('matters', 'matters') - 0.3, mk('matters', 'matters') + 1.2)))
  const gather = (i: number, k: number) => ease(seg(t, mk('some', 'gathered') + 0.1 + k * 0.1 + i * 0.07, mk('some', 'gathered') + 0.9 + k * 0.1 + i * 0.07))
  const dull = ease(seg(t, mk('some', 'others') - 0.2, mk('some', 'others') + 0.8)) // "Others... have not."
  const fade = 1 - 0.82 * ease(seg(t, mk('matters', 'matters') - 0.1, mk('matters', 'matters') + 1.3))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={room} tint="20,70,56" dust={30} seed={44} cy={46} />

      {/* two red eyes in the dark, and the Dark Mark in the sky */}
      <At y={-15.5} style={{ opacity: eyes * 0.7 }}>
        <svg viewBox="-30 -6 60 12" style={{ width: '60em', height: '12em', overflow: 'visible', filter: 'drop-shadow(0 0 0.7em #ff1f35)' }}>
          <path d="M-24 0 Q-14 -5 -4 0 Q-14 3 -24 0Z M24 0 Q14 -5 4 0 Q14 3 24 0Z" fill="#ff3340" />
          <path d="M-14 -3.4 V3.4 M14 -3.4 V3.4" stroke="#14020a" strokeWidth="0.9" />
        </svg>
      </At>
      <At y={-16.5} style={{ opacity: mark }}>
        <DarkMark t={t} glow={0.9} style={{ width: '11em', height: '12.1em' }} />
      </At>

      {/* the hunt so far: every team's seven Anchors, some collected and some not */}
      {TEAM_COLORS.slice(0, TEAMS).map((color, k) => (
        <div key={color}>
          <At x={teamX(k)} y={-5.6} style={{ opacity: banners * (0.35 + 0.65 * fade) }}>
            <Banner color={color} label={ROMAN[k]} style={{ width: '5em', height: 'auto', display: 'block' }} />
          </At>
          {Array.from({ length: 7 }, (_, i) => {
            const got = LIT[k][i]
            const lit = got ? gather(i, k) : 0
            const o = (0.22 + 0.78 * lit) * fade * banners
            return (
              <At key={i} x={teamX(k)} y={ROW_Y(i)} style={{ opacity: o }}>
                <Emblem i={i} size={2.4} glow={0.15 + lit * 0.9} color={got && lit > 0.05 ? undefined : dull > 0.5 && !got ? '#ff5a5a' : '#46506b'} />
              </At>
            )
          })}
        </div>
      ))}

      <Mist t={t} amount={fog} height={26} seed={8} />
      <Fades t={t} seconds={SCENE1_SECONDS} inFor={2.4} outFor={1.2} />
    </div>
  )
}
