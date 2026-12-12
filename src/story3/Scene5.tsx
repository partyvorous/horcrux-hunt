import { Banner, DarkMark, Pensieve, SnapeProfile } from './art'
import { At, Fades, Mist, ROMAN, Room, TEAMS, TEAM_COLORS, at, dur, goldText, mk, sceneSeconds, teamX } from './common'
import { ease, easeIn, easeOut, lerp, seg, window4 } from '../story/helpers'

/**
 * Scene 5, "The Final Warning". Snape, in silhouette, lit by the silver of his own memory. On "if you fail"
 * the memory cracks and the Dark Mark burns behind him. On "Begin." the seven banners rise, the mark
 * splits, and the title breaks through the dark with a thin line of sunrise.
 *
 * Voice cues come from cues.json: trust | fail | begin
 */
export const SCENE5_SECONDS = sceneSeconds(5)

const CRACKS = [
  'M0 0 L-6 -4 L-11 -3 L-17 -9 L-22 -8 L-30 -15 L-40 -17',
  'M0 0 L5 -5 L9 -3 L15 -10 L20 -9 L26 -16 L40 -19',
  'M0 0 L-4 5 L-9 4 L-13 11 L-21 10 L-27 17 L-40 20',
  'M0 0 L6 4 L11 5 L16 11 L23 10 L29 18 L40 22',
  'M0 0 L1 -8 L-2 -14 L1 -22',
]

export function Scene5({ t }: { t: number }) {
  const lightIn = ease(seg(t, 0.5, 3))
  const snape = ease(seg(t, at('trust') - 0.2, at('trust') + 2.2))
  const ghosts = window4(t, mk('trust', 'choose') - 0.3, mk('trust', 'choose') + 0.9, at('fail') - 0.4, at('fail') + 0.6) // the seven teams, remembered
  const crack = seg(t, mk('fail', 'fail') + 0.4, mk('fail', 'fail') + 1.9)
  const mark = ease(seg(t, mk('fail', 'fail') + 1.0, mk('fail', 'fail') + 2.8)) * (1 - ease(seg(t, at('begin') + 0.5, at('begin') + 1.7)))
  const split = ease(seg(t, at('begin') + 0.3, at('begin') + 1.4))
  const dim = ease(seg(t, mk('fail', 'fail') + 0.7, mk('fail', 'fail') + 2.7))
  const rise = (k: number) => easeIn(seg(t, at('begin') - 0.1 + k * 0.1, at('begin') + 1.6 + k * 0.1))
  const black = ease(seg(t, at('begin') + dur('begin') - 0.4, at('begin') + dur('begin') + 0.1)) // cut to black as "Begin." ends
  const titleAt = at('begin') + dur('begin') + 0.5 // the title strikes in the silence just after "Begin."
  const title = ease(seg(t, titleAt, titleAt + 1.8))
  const line = ease(seg(t, titleAt + 1.6, titleAt + 3.6))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={lightIn * (1 - black)} tint="90,110,170" dust={30} seed={5} cy={55} />

      <div style={{ opacity: 1 - black }}>
        {/* the memory's silver light and its basin, low and out of the way */}
        <At x={-14} y={13} style={{ opacity: lightIn * (1 - dim * 0.5) }}>
          <Pensieve t={t} glow={0.8} style={{ width: '34em', height: 'auto' }} />
        </At>
        <div className="absolute inset-0" style={{ opacity: lightIn * (1 - dim * 0.6), background: 'radial-gradient(ellipse 30em 36em at 36% 62%, rgba(190,210,255,0.22), transparent 70%)' }} />

        {/* the seven teams, ghosted in the background while he says "choose wisely" */}
        {TEAM_COLORS.slice(0, TEAMS).map((color, k) => (
          <At key={color} x={12 + (k - (TEAMS - 1) / 2) * (TEAMS === 8 ? 6.6 : 7.4)} y={-5 + Math.abs(k - (TEAMS - 1) / 2) * 0.6} style={{ opacity: ghosts * 0.5 }}>
            <Banner color={color} label={ROMAN[k]} style={{ width: '4.6em', height: 'auto', display: 'block' }} />
          </At>
        ))}

        {/* the Dark Mark, behind his head */}
        <At x={-10} y={-8} style={{ opacity: mark }}>
          <DarkMark t={t} glow={0.9} style={{ width: '24em', height: '26em', clipPath: split > 0.01 ? 'none' : undefined }} />
        </At>
        {split > 0.01 && split < 0.999 && (
          <At x={-10} y={-8} style={{ opacity: (1 - split) * mark }}>
            <div style={{ width: '0.3em', height: `${28 * split}em`, background: '#d8ffe6', boxShadow: '0 0 1em #3dff8a' }} />
          </At>
        )}

        {/* Snape, in profile, looking out over the hunt */}
        <At x={-14} y={3} style={{ opacity: snape }}>
          <SnapeProfile rim={dim > 0.5 ? '#9fe7bf' : '#cfe2ff'} style={{ height: '36em', width: 'auto', display: 'block', filter: `drop-shadow(0 0 1.2em rgba(${lerp(170, 70, dim)},${lerp(200, 255, dim)},${lerp(255, 160, dim)},0.45))` }} />
        </At>

        {/* the memory cracks */}
        <svg viewBox="-40 -22.5 80 45" className="absolute inset-0 h-full w-full" style={{ opacity: crack > 0 ? 0.95 : 0, filter: 'drop-shadow(0 0 0.4px #cfe2ff)' }}>
          {CRACKS.map((d, i) => (
            <path key={i} d={d} fill="none" stroke="#e8f0ff" strokeWidth="0.16" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - easeOut(seg(crack, i * 0.08, 0.7 + i * 0.08))} transform="translate(-14 -2)" />
          ))}
        </svg>

        {/* "Begin.": the seven banners rise out of the dark and leave */}
        {TEAM_COLORS.slice(0, TEAMS).map((color, k) => {
          const r = rise(k)
          if (r <= 0.001) return null
          return (
            <At key={color} x={teamX(k)} y={lerp(30, -34, r)} style={{ opacity: Math.min(1, r * 6) }}>
              <Banner color={color} label={ROMAN[k]} style={{ width: '7.4em', height: 'auto', display: 'block' }} />
            </At>
          )
        })}
      </div>

      <Mist t={t} amount={dim * (1 - black) * 0.8} height={22} seed={9} />
      <div className="absolute inset-0 bg-black" style={{ opacity: black }} />

      {/* the title, and a thin line of sunrise */}
      <At y={-1} style={{ opacity: title }}>
        <p style={{ ...goldText('1.5em', '0.9em'), color: '#9fe7bf', textShadow: '0 0 1em rgba(61,255,138,0.5)', marginBottom: '1.4em', textAlign: 'center' }}>The Last Contingency</p>
        <p className="text-center" style={{ ...goldText('9em', '0.12em'), lineHeight: 1, fontWeight: 600, textShadow: '0 0 0.3em rgba(255,214,140,0.6), 0 0 1.2em rgba(255,170,90,0.4)', transform: `scale(${1 + 0.03 * (1 - title)})` }}>
          Horcru<span style={{ color: '#7dffb0', textShadow: '0 0 0.3em rgba(61,255,138,0.9), 0 0 1.4em rgba(61,255,138,0.6)' }}>X</span>
        </p>
        <p className="text-center" style={{ ...goldText('3.4em', '1.2em'), marginTop: '0.4em', paddingLeft: '1.2em' }}>Hunt</p>
      </At>
      <At y={11.5} style={{ opacity: line }}>
        <div style={{ width: `${lerp(0, 56, line)}em`, height: '0.14em', background: 'linear-gradient(90deg, transparent, #ffd98c, #fff4d2, #ffd98c, transparent)', boxShadow: '0 0 1.2em 0.2em rgba(255,200,110,0.55)' }} />
      </At>
      <At y={11.5} style={{ opacity: line * 0.5 }}>
        <div style={{ width: `${lerp(0, 40, line)}em`, height: '8em', background: 'radial-gradient(ellipse closest-side, rgba(255,190,100,0.35), transparent)', transform: 'translate(0, -4em)' }} />
      </At>

      <Fades t={t} seconds={SCENE5_SECONDS} inFor={1.4} outFor={1.8} />
    </div>
  )
}
