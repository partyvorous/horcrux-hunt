import type { ReactNode } from 'react'
import { InkMap } from '../components/InkMap'
import { AREA_PRESETS } from '../lib/mapConfig'
import { At } from './Scene1'
import { ease, easeOut, echoSpots, lerp, rng, seg, window4 } from '../story/helpers'

/**
 * Scene 3, "Bound to Places" (about 31 seconds). The lights from the last scene settle onto an old ink
 * map of the city, one by one. Not objects, which wizards can find and break: places.
 *
 * Voice cues (seconds): "objects can be found, objects can be broken" 0.6 | "so the echoes were never
 * bound to objects" 4.2 | "they were bound to places" 8.0 | "forty-nine of them, scattered across a
 * city" 11.2 | "a street corner, a garden gate, a bench you have sat on" 15.0 | "the city you walk
 * through every day" 21.0 | "sleeping, waiting for someone to look" 24.5
 */
export const SCENE3_SECONDS = 31

const SPOTS = echoSpots()
const MAP_AREA = AREA_PRESETS[0].area
const COLORS = ['#4aa8ff', '#ffd23f', '#37e07f', '#ff9a2e', '#b45cff', '#6fe3ff', '#ff3b4a']
const LAND = (n: number) => 8.6 + ((n * 0.37) % 3.8)

// three spots near the middle that the camera visits: "a street corner, a garden gate, a bench"
const NAMED = (() => {
  const picks: number[] = []
  SPOTS.map((p, i) => ({ p, i }))
    .filter(({ p }) => Math.abs(p.x) < 24 && p.y > -9 && p.y < 7)
    .forEach(({ p, i }) => {
      if (picks.length < 3 && picks.every((j) => Math.hypot(SPOTS[j].x - p.x, SPOTS[j].y - p.y) > 11)) picks.push(i)
    })
  return picks
})()
const LABELS = ['a street corner', 'a garden gate', 'a bench you have sat on']
const LABEL_AT = [15.2, 16.6, 18.0]

const HALO = '0 0 0.35em #eedeb2, 0 0 0.8em #eedeb2, 0 0 1.4em #eedeb2, 0 0 2.2em #eedeb2'

function Caption({ t, a, b, c, d, y = 17, size = 3, ink = false, children }: { t: number; a: number; b: number; c: number; d: number; y?: number; size?: number; ink?: boolean; children: ReactNode }) {
  const o = window4(t, a, b, c, d)
  if (o <= 0.001) return null
  return (
    <At y={y} style={{ opacity: o, width: '70em', whiteSpace: 'normal', textAlign: 'center', transform: `translate(-50%, calc(-50% + ${(1 - ease(seg(t, a, b))) * 1.2}em))` }}>
      <p
        className={ink ? 'font-serif font-semibold italic leading-tight !text-[#2a1a0b]' : 'font-serif italic leading-tight text-parch-50'}
        style={{ fontSize: `${size}em`, textShadow: ink ? HALO : '0 0 0.6em rgba(0,0,0,0.9), 0 0 1.6em rgba(0,0,0,0.8)' }}
      >
        {children}
      </p>
    </At>
  )
}

export function Scene3({ t }: { t: number }) {
  // where scene 2 left the lights: the same 49 scattered positions
  const rd = rng(49)
  const far = Array.from({ length: 49 }, () => ({ x: (rd() - 0.5) * 74, y: (rd() - 0.5) * 38, d: rd() * 0.9, ph: rd() * 6 }))

  const fadeIn = 1 - ease(seg(t, 0.1, 0.8))
  const map = ease(seg(t, 3.8, 6.2)) * (1 - ease(seg(t, 29.3, 30.6)))
  const camera = ease(seg(t, 13, 23))
  const onMap = ease(seg(t, 5, 8)) // the lights turn from glowing in the dark to glowing on paper
  const out = 1 - ease(seg(t, 29.3, 30.6))

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: '#010208' }}>
      <div className="absolute inset-0" style={{ opacity: map, transform: `scale(${lerp(1, 1.32, camera)}) translate(${lerp(0, -3, camera)}em, ${lerp(0, 1.5, camera)}em)`, transformOrigin: '50% 50%' }}>
        <div className="parchment absolute inset-0" />
        <div className="parchment-stains pointer-events-none absolute inset-0" />
        <InkMap className="story-map absolute inset-0" area={MAP_AREA} reveal={ease(seg(t, 4.2, 10))} overlay={() => null} decor={<div className="parchment-burn absolute inset-0" />} />
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(12,8,2,0.7) 100%)' }} />
      </div>

      {/* the forty-nine lights, drifting where scene 2 left them, then falling onto their places */}
      <div className="absolute inset-0" style={{ transform: `scale(${lerp(1, 1.32, camera)}) translate(${lerp(0, -3, camera)}em, ${lerp(0, 1.5, camera)}em)`, transformOrigin: '50% 50%', opacity: out }}>
        {SPOTS.map((p, i) => {
          const f = far[i]
          const land = LAND(i)
          const k = easeOut(seg(t, land - 1.3, land))
          const x = lerp(f.x + Math.sin(t * 0.4 + f.ph) * 0.8, p.x, k)
          const y = lerp(f.y + Math.cos(t * 0.35 + f.ph) * 0.8, p.y, k) - Math.sin(k * Math.PI) * 3
          const ripple = seg(t, land, land + 1.6)
          const settled = ease(seg(t, land, land + 0.6))
          const colour = COLORS[Math.floor(i / 7)]
          const pulse = 0.8 + 0.2 * Math.sin(t * 2.2 + i * 1.7)
          const named = NAMED.indexOf(i)
          const hl = named >= 0 ? window4(t, LABEL_AT[named] - 0.2, LABEL_AT[named] + 0.4, 21.5, 23) : 0
          return (
            <div key={i}>
              <At x={x} y={y} style={{ opacity: (0.6 + 0.4 * onMap) * pulse }}>
                <div style={{ width: `${(3.2 + settled * 1.2 + hl * 3) * 1}em`, height: `${(3.2 + settled * 1.2 + hl * 3) * 1}em`, borderRadius: 9999, background: `radial-gradient(circle closest-side, ${colour}${onMap > 0.5 ? '99' : '88'}, ${colour}22 55%, transparent 100%)` }} />
              </At>
              <At x={x} y={y} style={{ opacity: 1 }}>
                <div style={{ width: `${0.9 - settled * 0.2 + hl * 0.4}em`, height: `${0.9 - settled * 0.2 + hl * 0.4}em`, borderRadius: 9999, background: '#fffaf0', boxShadow: `0 0 0.9em 0.25em ${colour}` }} />
              </At>
              {ripple > 0 && ripple < 1 && (
                <At x={p.x} y={p.y} style={{ opacity: (1 - ripple) * 0.85 }}>
                  <div style={{ width: `${1.5 + ripple * 6}em`, height: `${1.5 + ripple * 6}em`, borderRadius: 9999, border: '0.12em solid #7a3a10' }} />
                </At>
              )}
              {named >= 0 && hl > 0.01 && (
                <>
                  <At x={p.x} y={p.y} style={{ opacity: hl * 0.9 }}>
                    <div style={{ width: `${3 + hl * 2}em`, height: `${3 + hl * 2}em`, borderRadius: 9999, border: '0.12em solid #7a3a10' }} />
                  </At>
                  <At x={p.x} y={p.y + 3.4} style={{ opacity: hl }}>
                    <span className="font-serif font-semibold italic !text-[#2a1a0b]" style={{ fontSize: '1.5em', textShadow: HALO }}>{LABELS[named]}</span>
                  </At>
                </>
              )}
            </div>
          )
        })}
      </div>

      <Caption t={t} a={0.6} b={1.4} c={3.2} d={4.0} y={0} size={3}>Objects can be found. Objects can be broken.</Caption>
      <Caption t={t} a={4.4} b={5.2} c={6.6} d={7.6} y={-14} size={2.8}>So the echoes were never bound to objects.</Caption>
      <Caption t={t} a={8.0} b={8.8} c={10.4} d={11.2} y={15} size={4} ink>Bound to places.</Caption>
      <Caption t={t} a={11.4} b={12.2} c={13.8} d={14.6} y={15} size={3} ink>Forty-nine of them, across one city.</Caption>
      <Caption t={t} a={21.0} b={21.8} c={23.4} d={24.2} y={16} size={3.2} ink>The city you walk through every day.</Caption>
      <Caption t={t} a={24.6} b={25.4} c={28.4} d={29.4} y={16} size={3} ink>Sleeping. Waiting for someone to look.</Caption>

      <div className="absolute inset-0 bg-black" style={{ opacity: fadeIn }} />
    </div>
  )
}
