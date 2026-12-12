import { Banner } from './art'
import { At, Emblem, Fades, Mist, ROMAN, Room, TEAMS, TEAM_COLORS, at, mk, sceneSeconds, teamX } from './common'
import { VESSELS, ease, easeOut, lerp, seg, window4 } from '../story/helpers'

/**
 * Scene 3, "Seven Teams". The Ministry atrium. Seven banners fall, one for each team. Under each banner
 * the same seven Anchors, in the same order, and beside every Anchor a Fragment meant only for that team.
 * One column is lit: its seal breaks, once, and closes behind it. No one else can do that work.
 *
 * Voice cues come from cues.json: ministry | same | once
 */
export const SCENE3_SECONDS = sceneSeconds(3)

const TEAM_X = (k: number) => teamX(k)
const ROW_Y = (i: number) => -2.6 + i * 3.7
const BANNER_Y = -13.5
const US = 3 // the team whose column is lit (the one "meant only for you")

function Arches({ t, o }: { t: number; o: number }) {
  return (
    <svg viewBox="-40 -22.5 80 45" className="absolute inset-0 h-full w-full" style={{ opacity: o }}>
      <g fill="none" stroke="rgba(150,175,230,0.2)" strokeWidth="0.12">
        {[-36, -24, -12, 12, 24, 36].map((x) => (
          <path key={x} d={`M${x} 22.5 V-6`} />
        ))}
        {[-36, -12, 12].map((x) => (
          <path key={x} d={`M${x} -6 Q${x + 12} -26 ${x + 24} -6`} />
        ))}
        <path d="M-36 -6 Q-18 -22 0 -22" opacity="0.6" />
        <path d="M-40 18 H40" strokeOpacity="0.5" />
      </g>
      <ellipse cx="0" cy="21" rx="38" ry="3" fill="none" stroke="rgba(255,220,150,0.12)" strokeWidth="0.1" />
      <circle cx="0" cy={-17 + Math.sin(t * 0.5) * 0.2} r="2.2" fill="none" stroke="rgba(255,214,140,0.35)" strokeWidth="0.12" />
    </svg>
  )
}

export function Scene3({ t }: { t: number }) {
  const room = ease(seg(t, 0, 2.5))
  const arches = ease(seg(t, 1.2, 4))
  const drop = (k: number) => easeOut(seg(t, at('ministry') + 3.4 + k * 0.38, at('ministry') + 4.6 + k * 0.38))
  const lit = window4(t, mk('same', 'fragment') - 0.3, mk('same', 'fragment') + 1.0, at('once') + 8, at('once') + 9)
  const dim = ease(seg(t, mk('once', 'noone') - 0.2, mk('once', 'noone') + 1.0)) // the other teams step back
  const seal = ease(seg(t, at('once') + 0.2, at('once') + 1.2)) // the lit column's seal appears
  const brk = mk('once', 'once') + 0.3 // ...breaks...
  const shut = brk + 0.8 // ...and closes for good
  const fog = ease(seg(t, mk('once', 'once') + 0.4, mk('once', 'once') + 4))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={room} tint="38,52,100" dust={30} seed={33} cy={46} />
      <Arches t={t} o={arches} />

      {/* seven banners, one for each team, fall into place with a bell */}
      {TEAM_COLORS.slice(0, TEAMS).map((color, k) => {
        const d = drop(k)
        if (d <= 0.001) return null
        const settle = Math.sin(seg(t, at('ministry') + 3.4 + k * 0.38 + 0.9, at('ministry') + 5.6 + k * 0.38) * Math.PI * 3) * (1 - seg(t, at('ministry') + 4.3 + k * 0.38, at('ministry') + 5.6 + k * 0.38)) * 0.8
        const other = k === US ? 1 : 1 - dim * 0.65
        return (
          <At key={color} x={TEAM_X(k)} y={lerp(-33, BANNER_Y, d) + settle} style={{ opacity: other }}>
            <Banner color={color} label={ROMAN[k]} style={{ width: '7.4em', height: 'auto', display: 'block' }} />
          </At>
        )
      })}

      {/* under every banner: the same seven Anchors, and a Fragment meant only for that team */}
      {VESSELS.map((v, i) =>
        Array.from({ length: TEAMS }, (_, k) => {
          const rowIn = ease(seg(t, at('same') + 0.4 + i * 0.4, at('same') + 1.2 + i * 0.4))
          const fragIn = ease(seg(t, mk('same', 'but') + 0.3 + i * 0.12 + k * 0.05, mk('same', 'but') + 1.3 + i * 0.12 + k * 0.05))
          const mine = k === US
          const stepBack = mine ? 1 : 1 - dim * 0.78
          const glow = mine ? 1 + lit * 0.9 : 1
          // the lit column's seal: a ring that breaks on the first Anchor (once) and then closes
          const ring = mine && i === 0 ? seal * (1 - ease(seg(t, brk, brk + 0.25))) + ease(seg(t, shut, shut + 0.7)) * 0.6 : mine ? seal * 0.45 : 0
          const flash = mine && i === 0 ? Math.max(0, 1 - Math.abs(t - brk - 0.1) / 0.45) : 0
          return (
            <div key={`${i}-${k}`}>
              <At x={TEAM_X(k) - 2.2} y={ROW_Y(i)} style={{ opacity: rowIn * stepBack * 0.95 }}>
                <Emblem i={i} size={2.7} glow={0.7 * glow} />
              </At>
              <At x={TEAM_X(k) + 2.1} y={ROW_Y(i)} style={{ opacity: fragIn * stepBack }}>
                <div style={{ width: '1em', height: '1em', borderRadius: 9999, background: '#fff', boxShadow: `0 0 0.8em 0.2em ${v.color}, 0 0 2em 0.4em ${v.color}55`, transform: `scale(${1 + flash * 1.6})` }} />
              </At>
              {ring > 0.01 && (
                <At x={TEAM_X(k) + 2.1} y={ROW_Y(i)} style={{ opacity: ring }}>
                  <svg viewBox="-3 -3 6 6" style={{ width: '3.4em', height: '3.4em', transform: `rotate(${t * 40}deg)`, overflow: 'visible' }}>
                    <circle r="2.4" fill="none" stroke="#f1cf86" strokeWidth="0.18" strokeDasharray="0.9 0.5" style={{ filter: 'drop-shadow(0 0 0.3px #ffd98c)' }} />
                  </svg>
                </At>
              )}
              {flash > 0 && (
                <At x={TEAM_X(k) + 2.1} y={ROW_Y(i)} style={{ opacity: flash }}>
                  <div style={{ width: `${2 + (1 - flash) * 9}em`, height: `${2 + (1 - flash) * 9}em`, borderRadius: 9999, border: '0.12em solid #ffe9b0' }} />
                </At>
              )}
            </div>
          )
        }),
      )}

      {/* a pool of light on the team that is "meant only for you" */}
      <At x={TEAM_X(US)} y={4} style={{ opacity: lit * 0.55 }}>
        <div style={{ width: '12em', height: '40em', background: 'radial-gradient(ellipse closest-side, rgba(255,226,160,0.22), transparent)' }} />
      </At>

      <Mist t={t} amount={fog * 0.55} height={18} seed={7} />
      <Fades t={t} seconds={SCENE3_SECONDS} inFor={1.2} outFor={1.2} />
    </div>
  )
}
