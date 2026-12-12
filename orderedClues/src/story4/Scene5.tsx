import { DarkMark, Person } from '../story3/art'
import { At, Emblem, Fades, Mist, Room, at, goldText, mk, sceneSeconds } from './common'
import { ease, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 5, "The Temptation". One team of six, close up. What if the one you give him is a Death Eater? Two
 * futures play out: the traitor is gone and the hunt is complete... or a friend is lost and the traitor remains.
 * Then "Choose wisely": every face is a question. The Dark Mark and the scar burn, and the title closes the film.
 *
 * Voice cues come from cues.json: think | death | traitor | choose | price
 */
export const SCENE5_SECONDS = sceneSeconds(5)

const X = (j: number) => (j - 2.5) * 11
const FY = 5
const DE = 3 // the Death Eater among them
const FRIEND = 1 // the friend who might be given up by mistake
const GOLD = '#f1cf86'

/** motes of light rising from where a figure stood, from time `t0` */
function Motes({ x, color, t, t0, seed }: { x: number; color: string; t: number; t0: number; seed: number }) {
  const p = seg(t, t0, t0 + 2.4)
  if (p <= 0 || p >= 1) return null
  const r = rng(seed)
  return (
    <>
      {Array.from({ length: 16 }, (_, i) => {
        const a = r()
        const b = r()
        const q = Math.min(1, Math.max(0, p * 1.3 - a * 0.3))
        return (
          <At key={i} x={x + (b - 0.5) * 5 + Math.sin(q * 6 + i) * 0.8} y={FY + 1 - q * 15} style={{ opacity: (1 - q) * 0.9 }}>
            <div style={{ width: '0.5em', height: '0.5em', borderRadius: 9999, background: '#fff', boxShadow: `0 0 0.8em 0.2em ${color}` }} />
          </At>
        )
      })}
    </>
  )
}

export function Scene5({ t }: { t: number }) {
  const gather = ease(seg(t, at('think') - 1.2, at('think') + 0.8))
  const dim = ease(seg(t, mk('death', 'serve'), mk('death', 'serve') + 1.5)) * 0.4
  const flicker = window4(t, mk('death', 'serve') + 0.5, mk('death', 'serve') + 0.9, mk('death', 'serve') + 1.5, mk('death', 'serve') + 2.1)
  const q1 = window4(t, mk('death', 'whatif'), mk('death', 'whatif') + 0.7, mk('traitor', 'traitor') - 0.3, mk('traitor', 'traitor') + 0.3)
  const maskSolid = ease(seg(t, mk('death', 'deatheater') - 0.2, mk('death', 'deatheater') + 0.8))

  // future one: the traitor is gone, the hunt is complete
  const deGone = ease(seg(t, mk('traitor', 'traitor') + 0.2, mk('traitor', 'traitor') + 1.4))
  const deBack = ease(seg(t, mk('traitor', 'or') + 0.1, mk('traitor', 'or') + 0.9))
  const deOpacity = 1 - deGone * (1 - deBack)
  const gold = window4(t, mk('traitor', 'completed') - 0.2, mk('traitor', 'completed') + 0.9, mk('traitor', 'or') - 0.2, mk('traitor', 'or') + 0.5)
  // future two: a friend is lost, the traitor remains and smiles
  const friendGone = ease(seg(t, mk('traitor', 'friend') + 0.1, mk('traitor', 'friend') + 1.2)) * (1 - ease(seg(t, at('choose') - 0.5, at('choose') + 0.5)))
  const smile = window4(t, mk('traitor', 'remains') - 0.1, mk('traitor', 'remains') + 0.8, at('choose') - 0.2, at('choose') + 0.6)

  // choose wisely: all six, none known
  const choose = window4(t, mk('choose', 'choose'), mk('choose', 'choose') + 1.0, at('price') - 0.6, at('price') + 0.4)
  const maskHidden = 1 - ease(seg(t, at('choose') - 0.4, at('choose') + 0.3))
  // the price
  const markIn = ease(seg(t, mk('price', 'price') - 0.3, mk('price', 'price') + 1.2))
  const collect = Math.max(0, 1 - Math.abs(t - (mk('price', 'collect') + 0.15)) / 0.5)
  const figures = 1 - ease(seg(t, mk('price', 'price') - 0.6, mk('price', 'price') + 0.8))
  const titleAt = at('price') + 8.2
  const title = ease(seg(t, titleAt, titleAt + 1.8))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <Room t={t} hum={gather} tint={smile > 0.3 || maskSolid > 0.4 ? '20,64,50' : '30,42,86'} dust={26} seed={31} cy={50} />
      <div className="absolute inset-0" style={{ opacity: gold * 0.8, background: 'radial-gradient(ellipse at 50% 60%, rgba(255,205,120,0.38), transparent 70%)' }} />

      {/* the six */}
      {Array.from({ length: 6 }, (_, j) => {
        const bad = j === DE
        const friend = j === FRIEND
        const base = gather * figures
        const o = bad ? base * deOpacity * (1 - dim * 0 ) : friend ? base * (1 - friendGone) : base * (1 - dim * 0.6 * (1 - choose))
        const mask = bad ? Math.max(flicker, maskSolid * (1 - deGone * (1 - deBack)) * maskHidden, smile) : 0
        const glow = bad ? Math.max(flicker * 0.7, maskSolid * 0.8 * maskHidden, smile) : friend ? gold * 0.5 : gold * 0.6
        return (
          <div key={j}>
            <At x={X(j)} y={FY} style={{ opacity: o }}>
              <div style={{ filter: `drop-shadow(0 0 ${0.4 + glow * 1.4}em ${bad ? `rgba(70,255,150,${0.3 + glow * 0.6})` : `rgba(255,214,140,${0.15 + glow * 0.7})`})` }}>
                <Person color={bad ? '#46ff92' : GOLD} mask={mask} style={{ width: '8.4em', height: 'auto', display: 'block' }} />
              </div>
            </At>
            {friend && friendGone > 0.02 && (
              <At x={X(j)} y={FY + 0.6} style={{ opacity: friendGone * 0.8 }}>
                <div style={{ width: '7.8em', height: '9.6em', borderRadius: '3.6em 3.6em 0.6em 0.6em', border: `0.12em dashed ${GOLD}` }} />
              </At>
            )}
            {bad && deGone > 0.02 && deBack < 0.5 && (
              <At x={X(j)} y={FY + 0.6} style={{ opacity: deGone * (1 - deBack) * 0.7 }}>
                <div style={{ width: '7.8em', height: '9.6em', borderRadius: '3.6em 3.6em 0.6em 0.6em', border: '0.12em dashed #46ff92' }} />
              </At>
            )}
            {/* "Choose wisely": a question over every one of them */}
            <At x={X(j)} y={-6} style={{ opacity: choose * 0.9 }}>
              <p style={{ ...goldText('5em', '0'), color: j === DE || j === FRIEND ? GOLD : GOLD, textShadow: '0 0 0.5em rgba(255,214,140,0.6)' }}>?</p>
            </At>
          </div>
        )
      })}
      <Motes x={X(DE)} color="#3dff8a" t={t} t0={mk('traitor', 'traitor') + 0.2} seed={2} />
      <Motes x={X(FRIEND)} color="#ffd98c" t={t} t0={mk('traitor', 'friend') + 0.1} seed={5} />

      {/* the question over the one who may be a Death Eater */}
      <At x={X(DE)} y={-7} style={{ opacity: q1 }}>
        <p style={{ ...goldText('6em', '0'), color: '#7dffb0', textShadow: '0 0 0.5em rgba(61,255,138,0.8)' }}>?</p>
      </At>
      {/* the two futures, named once, small */}
      <At y={17.5} style={{ opacity: gold * 0.9 }}>
        <p style={goldText('1.3em', '0.7em')}>The hunt is complete</p>
      </At>
      <At y={17.5} style={{ opacity: smile * 0.9 }}>
        <p style={{ ...goldText('1.3em', '0.7em'), color: '#7dffb0', textShadow: '0 0 0.8em rgba(61,255,138,0.6)' }}>The traitor remains</p>
      </At>

      {/* the price: the Dark Mark, and the scar that burns beneath it */}
      <At y={-6} style={{ opacity: markIn * (1 - ease(seg(t, titleAt - 1, titleAt + 0.6))) }}>
        <DarkMark t={t} glow={1.2} style={{ width: '22em', height: '24.2em' }} />
      </At>
      <At y={13} style={{ opacity: markIn * (1 - ease(seg(t, titleAt - 1, titleAt + 0.6))) }}>
        <Emblem i={6} size={9} glow={1.6 + collect * 4} />
      </At>
      <div className="absolute inset-0" style={{ opacity: collect * 0.5, background: 'radial-gradient(ellipse at 50% 55%, rgba(255,70,60,0.85), transparent 70%)' }} />

      <Mist t={t} amount={Math.max(smile * 0.7, maskSolid * 0.5, markIn * 0.7) * (1 - title)} height={24} seed={14} />

      {/* the title */}
      <At y={-1} style={{ opacity: title }}>
        <p className="text-center" style={{ ...goldText('1.4em', '0.9em'), color: '#9fe7bf', textShadow: '0 0 1em rgba(61,255,138,0.5)', marginBottom: '1.2em', paddingLeft: '0.9em' }}>HorcruX Hunt</p>
        <p className="text-center" style={{ ...goldText('6.6em', '0.1em'), lineHeight: 1.05, fontWeight: 600, textShadow: '0 0 0.3em rgba(255,214,140,0.6), 0 0 1.2em rgba(255,170,90,0.4)' }}>The Final</p>
        <p className="text-center" style={{ ...goldText('6.6em', '0.1em'), lineHeight: 1.05, fontWeight: 600, textShadow: '0 0 0.3em rgba(255,214,140,0.6), 0 0 1.2em rgba(255,170,90,0.4)' }}>
          Horcru<span style={{ color: '#ff6a5a', textShadow: '0 0 0.3em rgba(255,70,60,0.9), 0 0 1.4em rgba(255,60,50,0.6)' }}>X</span>
        </p>
      </At>

      <Fades t={t} seconds={SCENE5_SECONDS} inFor={1.4} outFor={2.2} />
    </div>
  )
}
