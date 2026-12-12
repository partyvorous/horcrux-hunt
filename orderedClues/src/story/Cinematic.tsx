import type { CSSProperties, ReactNode } from 'react'
import { InkMap } from '../components/InkMap'
import { SnapeCurtain } from '../components/SnapeCurtain'
import { Emblem } from '../components/ui'
import { AREA_PRESETS } from '../lib/mapConfig'
import { DarkLord, DeathEater, Warden } from './Avatars'
import { ROMAN, TOTAL_SECONDS, VESSELS, VESSEL_PATHS, ease, easeIn, easeOut, echoSpots, lerp, rng, seg, window4 } from './helpers'

/**
 * "The Forty-Nine": a three-minute story told with light and ink. The whole film is a function of t,
 * the second we are at, so the same code plays live on a projector and renders frame by frame to a video.
 * Everything is laid out on an 80 x 45 "em" stage that scales to any screen.
 */
const ECHOES = echoSpots()
const MAP_AREA = AREA_PRESETS[0].area

/** place something at (x, y) em from the centre of the stage */
function At({ x = 0, y = 0, children, style }: { x?: number; y?: number; children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="absolute" style={{ left: `calc(50% + ${x}em)`, top: `calc(50% + ${y}em)`, transform: 'translate(-50%, -50%)', whiteSpace: 'nowrap', ...style }}>
      {children}
    </div>
  )
}

/** a line of text that fades in, holds, and fades out */
function Line({ t, a, b, c, d, children, className = '', y = 17, size = 2.6, shadow }: { t: number; a: number; b: number; c: number; d: number; children: ReactNode; className?: string; y?: number; size?: number; shadow?: string }) {
  const o = window4(t, a, b, c, d)
  if (o <= 0.001) return null
  return (
    <At y={y} style={{ opacity: o, width: '70em', whiteSpace: 'normal', textAlign: 'center', transform: `translate(-50%, calc(-50% + ${(1 - ease(seg(t, a, b))) * 1.2}em))` }}>
      <p className={`font-serif italic leading-tight text-parch-50 ${className}`} style={{ fontSize: `${size}em`, textShadow: shadow ?? '0 0 0.6em rgba(0,0,0,0.9), 0 0 1.6em rgba(0,0,0,0.8)' }}>
        {children}
      </p>
    </At>
  )
}

const gold = 'gold-text font-display uppercase'

/** stars, drifting embers and a warm glow low on the horizon */
function Sky({ t }: { t: number }) {
  const r = rng(3)
  const stars = Array.from({ length: 70 }, () => ({ x: r() * 100, y: r() * 70, s: 0.12 + r() * 0.25, p: r() * 6, sp: 0.6 + r() * 1.8 }))
  const e = rng(11)
  const embers = Array.from({ length: 46 }, () => ({ x: e() * 100, s: 0.18 + e() * 0.4, sp: 0.012 + e() * 0.03, ph: e(), w: e() * 6 }))
  return (
    <div className="absolute inset-0 overflow-hidden" style={{ background: 'radial-gradient(ellipse at 50% 20%, #0f1730 0%, #070a16 55%, #03040a 100%)' }}>
      {stars.map((s, i) => (
        <span key={i} className="absolute rounded-full bg-parch-50" style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.s}em`, height: `${s.s}em`, opacity: 0.25 + 0.55 * Math.abs(Math.sin(t * s.sp + s.p)) }} />
      ))}
      {embers.map((m, i) => {
        const a = (t * m.sp + m.ph) % 1
        return (
          <span
            key={i}
            className="absolute rounded-full"
            style={{
              left: `${m.x + Math.sin(t * 0.7 + m.w) * 1.4}%`,
              top: `${108 - a * 120}%`,
              width: `${m.s}em`,
              height: `${m.s}em`,
              background: 'radial-gradient(circle closest-side, #fff3c8 0%, #ffb347 45%, rgba(255,150,40,0) 72%)',
              opacity: Math.sin(a * Math.PI) * 0.8,
            }}
          />
        )
      })}
      <div className="absolute inset-x-0 bottom-0 h-1/3" style={{ background: 'radial-gradient(ellipse at 50% 120%, rgba(224,160,70,0.2), transparent 70%)' }} />
    </div>
  )
}

function Medallion({ children, color, size = 7, glow = 0.5 }: { children: ReactNode; color: string; size?: number; glow?: number }) {
  return (
    <div
      className="relative flex items-center justify-center rounded-full"
      style={{
        width: `${size}em`,
        height: `${size}em`,
        border: `0.18em solid ${color}`,
        background: 'radial-gradient(circle at 35% 28%, #1c2234 0%, #0b0e17 72%)',
        boxShadow: `0 0 ${2.4 * glow}em ${0.5 * glow}em ${color}88, inset 0 0 ${1.2 * glow}em ${color}55`,
      }}
    >
      <div className="absolute rounded-full" style={{ inset: '8%', border: `0.06em solid ${color}66` }} />
      {children}
    </div>
  )
}

const vesselX = (i: number) => (i - 3) * 10

/** scene 0 and 1: the title, and the seven vessels that were destroyed */
function Opening({ t }: { t: number }) {
  const title = window4(t, 3.5, 6, 10.5, 12.5)
  const pres = window4(t, 1, 2.6, 4.5, 6)
  return (
    <>
      <At y={-3} style={{ opacity: pres, letterSpacing: '0.5em' }}>
        <p className="font-sans uppercase text-gold-200/80" style={{ fontSize: '1.3em' }}>Partyvorous presents</p>
      </At>
      <At y={0} style={{ opacity: title, transform: `translate(-50%, -50%) scale(${lerp(0.94, 1, ease(seg(t, 3.5, 9)))})` }}>
        <div className="flex flex-col items-center gap-[1.4em]">
          <span className="drop-shadow-[0_0_18px_rgba(220,192,120,0.6)]">
            <Emblem size={96} />
          </span>
          <h1 className={gold} style={{ fontSize: '6.4em', letterSpacing: '0.12em', lineHeight: 1 }}>The Horcrux Hunt</h1>
          <p className="font-serif italic text-parch-100" style={{ fontSize: '2.4em' }}>The Forty-Nine</p>
        </div>
      </At>

      <Line t={t} a={13.5} b={15.5} c={19} d={21} size={3}>You were told it was over.</Line>
      {VESSELS.map((v, i) => {
        const born = 16 + i * 1.7
        const dies = 27.5 + i * 0.95
        const appear = ease(seg(t, born, born + 1.2))
        const crack = seg(t, dies, dies + 0.7)
        const burst = seg(t, dies + 0.55, dies + 2.2)
        const gone = t > dies + 0.7
        const out = 1 - ease(seg(t, 36.5, 38.5))
        const rr = rng(40 + i)
        return (
          <div key={v.name} style={{ opacity: out }}>
            {!gone && (
              <At x={vesselX(i)} y={-2} style={{ opacity: appear, transform: `translate(-50%, -50%) scale(${lerp(0.7, 1, easeOut(seg(t, born, born + 1.2))) + crack * 0.08}) translateX(${Math.sin(t * 60) * crack * 0.25}em)` }}>
                <Medallion color={v.color} size={7.4} glow={0.4 + appear * 0.6 - crack * 0.4}>
                  <svg viewBox="0 0 48 48" style={{ width: '3.7em', height: '3.7em', filter: `drop-shadow(0 0 0.4em ${v.color})` }}>
                    <path d={VESSEL_PATHS[i]} fill="none" stroke="#f1dfae" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {crack > 0 && (
                    <svg viewBox="0 0 48 48" className="absolute inset-0" style={{ opacity: crack }}>
                      <path d="M24 2 L21 14 L27 22 L20 31 L25 46" stroke="#fff" strokeWidth="1" fill="none" />
                      <path d="M5 16 L16 20 L21 14 M43 30 L32 28 L27 22" stroke="#fff" strokeWidth="0.8" fill="none" />
                    </svg>
                  )}
                </Medallion>
              </At>
            )}
            {appear > 0.1 && (
              <At x={vesselX(i)} y={3.6} style={{ opacity: gone ? 0 : appear }}>
                <p className="font-display uppercase text-parch-300" style={{ fontSize: '1.05em', letterSpacing: '0.2em' }}>{v.name}</p>
              </At>
            )}
            {gone &&
              Array.from({ length: 16 }, (_, k) => {
                const ang = rr() * Math.PI * 2
                const dist = (3 + rr() * 6) * easeOut(burst)
                return <At key={k} x={vesselX(i) + Math.cos(ang) * dist} y={-2 + Math.sin(ang) * dist * 0.8 - burst * 4} style={{ opacity: (1 - burst) * 0.9, width: '0.5em', height: '0.5em', borderRadius: 9999, background: v.color, boxShadow: `0 0 0.8em ${v.color}` }}>{null}</At>
              })}
            {gone && (
              <At x={vesselX(i)} y={-2 - burst * 0.5} style={{ opacity: ease(seg(t, dies + 1.4, dies + 2.4)) * out, width: '1.1em', height: '1.1em', borderRadius: 9999, background: `radial-gradient(circle closest-side, #fff 0%, ${v.color} 40%, transparent 72%)`, boxShadow: `0 0 1.6em ${v.color}` }}>{null}</At>
            )}
          </div>
        )
      })}
      <Line t={t} a={33.5} b={35.5} c={38} d={40} size={2.8}>Seven Horcruxes. Seven vessels, destroyed.</Line>
    </>
  )
}

/** scene 2: he believed in numbers, and the Mirror Rite makes seven sevens */
function Numbers({ t }: { t: number }) {
  if (t < 39 || t > 80) return null
  const seven = window4(t, 47, 51, 56, 59)
  const lord = window4(t, 41, 45, 53, 57)
  const orbs = ease(seg(t, 39, 41)) * (1 - ease(seg(t, 76, 78)))
  const rise = ease(seg(t, 58, 61))
  const flash = Math.max(0, 1 - Math.abs(t - 62) / 1.2)
  const count = Math.round(7 + 42 * ease(seg(t, 63, 71)))
  const fin = window4(t, 70, 72, 75, 77)
  return (
    <>
      <At y={4} style={{ opacity: lord * 0.75, height: '34em' }}>
        <DarkLord t={t} style={{ height: '34em', width: '23em' }} />
      </At>
      <At y={-1} style={{ opacity: seven * 0.28 }}>
        <p className="gold-text font-display" style={{ fontSize: '30em', lineHeight: 1 }}>7</p>
      </At>
      <At y={-2} style={{ opacity: seg(t, 62, 62.1) < 1 ? 0 : 0 }}>{null}</At>
      {flash > 0 && <div className="absolute inset-0" style={{ background: `radial-gradient(circle at 50% 30%, rgba(255,236,170,${flash * 0.75}), transparent 60%)` }} />}

      {/* the seven orbs, and from each, seven echoes */}
      {VESSELS.map((v, i) => {
        const y0 = lerp(-2, -15, rise)
        return (
          <div key={v.name}>
            <At x={vesselX(i) * (0.62 + 0.38 * 1)} y={y0} style={{ opacity: orbs * (1 - seg(t, 62.4, 63)), width: '1.4em', height: '1.4em', borderRadius: 9999, background: `radial-gradient(circle closest-side, #fff 0%, ${v.color} 40%, transparent 72%)`, boxShadow: `0 0 2em ${v.color}` }}>{null}</At>
            {Array.from({ length: 7 }, (_, j) => {
              const ta = 62.4 + j * 0.45 + i * 0.07
              const k = easeOut(seg(t, ta, ta + 1.7))
              const lx = (i - 3) * 6.6
              const ly = lerp(-15, -11 + j * 3.1 - 1, k)
              const o = ease(seg(t, ta, ta + 0.4)) * (1 - ease(seg(t, 76, 78)))
              return (
                <At key={j} x={lerp(vesselX(i) * 0.62 + vesselX(i) * 0.38, lx, k)} y={ly} style={{ opacity: o, width: `${0.9 + 0.25 * Math.sin(t * 3 + i + j)}em`, height: `${0.9 + 0.25 * Math.sin(t * 3 + i + j)}em`, borderRadius: 9999, background: `radial-gradient(circle closest-side, #fff 0%, ${v.color} 42%, transparent 74%)`, boxShadow: `0 0 1.1em ${v.color}` }}>{null}</At>
              )
            })}
          </div>
        )
      })}

      {t > 63 && t < 78 && (
        <At y={14} style={{ opacity: ease(seg(t, 63.5, 65)) * (1 - ease(seg(t, 75, 77))) }}>
          <p className={gold} style={{ fontSize: '2.4em', letterSpacing: '0.3em' }}>7 × 7 = <span style={{ fontSize: '1.8em' }}>{count}</span></p>
        </At>
      )}
      <Line t={t} a={41} b={43} c={46} d={48} size={3}>But he never believed in luck.</Line>
      <Line t={t} a={48} b={50} c={55.5} d={58} size={3}>He believed in numbers.</Line>
      <Line t={t} a={52} b={54} c={57.5} d={59} size={2.2} y={20}>Seven. The most powerfully magical number.</Line>
      <Line t={t} a={59.5} b={61.5} c={64} d={66} size={3.4} y={-17}><span className={gold} style={{ letterSpacing: '0.3em' }}>The Mirror Rite</span></Line>
      <Line t={t} a={71.5} b={73} c={76} d={78.5} size={3.2} y={19}>Forty-nine echoes of a soul.</Line>
      <div style={{ opacity: fin }} />
    </>
  )
}

/** scene 3: the echoes are bound to places, on the old ink map */
function Places({ t }: { t: number }) {
  if (t < 75 || t > 112) return null
  const on = ease(seg(t, 76, 79)) * (1 - ease(seg(t, 106, 109.5)))
  return (
    <>
      <div className="absolute inset-0" style={{ opacity: on, transform: `scale(${lerp(1, 1.1, seg(t, 76, 108))})` }}>
        <div className="parchment absolute inset-0" />
        <div className="parchment-stains pointer-events-none absolute inset-0" />
        <InkMap className="story-map absolute inset-0" area={MAP_AREA} reveal={ease(seg(t, 77, 89))} overlay={() => null} decor={<div className="parchment-burn absolute inset-0" />} />
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(12,8,2,0.7) 100%)' }} />
      </div>
      {ECHOES.map((p, i) => {
        const land = 86.5 + ((i * 0.29) % 14)
        const k = easeOut(seg(t, land - 1.1, land))
        const ripple = seg(t, land, land + 1.6)
        const o = k * on
        return (
          <div key={i}>
            <At x={p.x} y={p.y - (1 - k) * 22} style={{ opacity: o, width: '1.1em', height: '1.1em', borderRadius: 9999, background: 'radial-gradient(circle closest-side, #fff 0%, #ffcf6a 40%, rgba(255,160,40,0) 75%)', boxShadow: `0 0 ${1.2 + 0.5 * Math.sin(t * 2.5 + i)}em #ffb347` }}>{null}</At>
            {ripple > 0 && ripple < 1 && <At x={p.x} y={p.y} style={{ opacity: (1 - ripple) * on * 0.8, width: `${2 + ripple * 5}em`, height: `${2 + ripple * 5}em`, borderRadius: 9999, border: '0.12em solid #7a3a10' }}>{null}</At>}
          </div>
        )
      })}
      <Line t={t} a={80} b={82} c={87} d={89} size={3} className="!text-[#2a1a0b] font-semibold" shadow="0 0 0.35em #eedeb2, 0 0 0.8em #eedeb2, 0 0 1.4em #eedeb2, 0 0 2.2em #eedeb2">Not bound to objects, which wizards can destroy.</Line>
      <Line t={t} a={90} b={92} c={98} d={100} size={3} className="!text-[#2a1a0b] font-semibold" shadow="0 0 0.35em #eedeb2, 0 0 0.8em #eedeb2, 0 0 1.4em #eedeb2, 0 0 2.2em #eedeb2">Bound to places.</Line>
      <Line t={t} a={99.5} b={101.5} c={105} d={108} size={2.8} className="!text-[#2a1a0b] font-semibold" shadow="0 0 0.35em #eedeb2, 0 0 0.8em #eedeb2, 0 0 1.4em #eedeb2, 0 0 2.2em #eedeb2">In the city you walk through every day.</Line>
    </>
  )
}

/** scene 4: the seven Wardens, and the Death Eater among them */
function Wardens({ t }: { t: number }) {
  if (t < 107 || t > 166) return null
  const house = (i: number) => ({ x: (i - 3) * 10.2, c: VESSELS[i].color })
  const out = 1 - ease(seg(t, 158, 161))
  const shadow = ease(seg(t, 141, 144)) * (1 - ease(seg(t, 153, 156)))
  const watcher = window4(t, 148.5, 151, 158, 160.5)
  return (
    <div style={{ opacity: out }}>
      {shadow > 0 && (
        <At x={house(4).x} y={-3.5} style={{ opacity: shadow * 0.9, width: '18em' }}>
          <DeathEater t={t} style={{ width: '18em', height: '25.2em' }} />
        </At>
      )}
      {Array.from({ length: 7 }, (_, i) => {
        const h = house(i)
        const a = ease(seg(t, 110 + i * 0.9, 112.5 + i * 0.9))
        const isDE = i === 4
        return (
          <div key={i}>
            <At x={h.x} y={-1 + (1 - a) * 8} style={{ opacity: a, width: '9em' }}>
              <div style={{ filter: isDE && shadow > 0 ? `saturate(${1 - shadow * 0.6}) brightness(${1 - shadow * 0.25})` : undefined }}>
                <Warden color={h.c} t={t + i * 0.7} seed={i} style={{ width: '9em', height: '12.6em' }} />
              </div>
            </At>
            <At x={h.x} y={9} style={{ opacity: a }}>
              <p className="font-display text-parch-300" style={{ fontSize: '1.2em', letterSpacing: '0.25em' }}>{ROMAN[i]}</p>
            </At>
            {isDE && shadow > 0 && (
              <At x={h.x} y={-19.5} style={{ opacity: shadow }}>
                <svg viewBox="0 0 60 60" style={{ width: '6em', height: '6em', filter: 'drop-shadow(0 0 0.8em #6bff8f)' }}>
                  <circle cx="30" cy="22" r="9" fill="none" stroke="#6bff8f" strokeWidth="2" />
                  <path d="M24 17 L21 30 M36 17 L39 30 M30 20 L30 33" stroke="#6bff8f" strokeWidth="2" strokeLinecap="round" fill="none" />
                  <path d="M12 40 C20 32 36 52 48 42" stroke="#6bff8f" strokeWidth="2.6" fill="none" strokeLinecap="round" />
                </svg>
              </At>
            )}
          </div>
        )
      })}
      <At x={31} y={-13} style={{ opacity: watcher }}>
        <SnapeCurtain peeking={false} openness={ease(seg(t, 150, 151.6)) * (1 - ease(seg(t, 157.5, 159)))} t={t} style={{ width: '12em', height: '14.6em' }} />
      </At>
      <Line t={t} a={108} b={110} c={116} d={118} size={3}>Seven houses remain.</Line>
      <Line t={t} a={118.5} b={120.5} c={125} d={127} size={3}>You are the Seven Wardens.</Line>
      <Line t={t} a={127} b={129} c={131} d={132.5} size={2.3}>Seven Potters once stood so that one could live.</Line>
      <Line t={t} a={130.8} b={132.5} c={137} d={139} size={2.3} y={20.5}>Now seven stand so that all of us can.</Line>
      <Line t={t} a={133.5} b={135.5} c={140} d={142} size={3}>But his followers never left.</Line>
      <Line t={t} a={142.5} b={144.5} c={150} d={152} size={3}>Among you walks a Death Eater.</Line>
      <Line t={t} a={151} b={153} c={157} d={159.5} size={3}>Stay together. He is watching.</Line>
    </div>
  )
}

/** scene 6: the echoes gather into one star, and the first one wakes */
function Waking({ t }: { t: number }) {
  if (t < 159 || t > TOTAL_SECONDS) return null
  const gather = easeIn(seg(t, 161, 168.5))
  const bloom = ease(seg(t, 168, 172)) * (1 - ease(seg(t, 178.5, 181)))
  const appear = ease(seg(t, 159.5, 162))
  const end = 1 - ease(seg(t, 180, 182))
  return (
    <div style={{ opacity: end }}>
      {ECHOES.map((p, i) => (
        <At key={i} x={lerp(p.x, 0, gather)} y={lerp(p.y, -3, gather)} style={{ opacity: appear * (1 - seg(t, 168, 169)), width: '0.9em', height: '0.9em', borderRadius: 9999, background: 'radial-gradient(circle closest-side, #fff 0%, #ffcf6a 40%, rgba(255,160,40,0) 75%)', boxShadow: '0 0 1.2em #ffb347' }}>{null}</At>
      ))}
      <At y={-3} style={{ opacity: bloom, width: `${4 + bloom * 26}em`, height: `${4 + bloom * 26}em`, borderRadius: 9999, background: 'radial-gradient(circle closest-side, #fff 0%, #ffe9a8 22%, rgba(255,190,80,0.45) 48%, transparent 72%)' }}>{null}</At>
      <Line t={t} a={168} b={170} c={174} d={176} size={3.4}>The first echo is waking.</Line>
      <Line t={t} a={174.5} b={176} c={180} d={182} size={3.6}>Find it.</Line>
    </div>
  )
}

export function Cinematic({ t }: { t: number }) {
  const fadeIn = 1 - ease(seg(t, 0, 1.2))
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#03040a]" style={{ fontSize: 'min(100vw / 80, 100vh / 45)' }}>
      <Sky t={t} />
      <Opening t={t} />
      <Numbers t={t} />
      <Places t={t} />
      <Wardens t={t} />
      <Waking t={t} />
      <div className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 50%, transparent 55%, rgba(0,0,0,0.65) 100%)' }} />
      <div className="pointer-events-none absolute inset-0 bg-black" style={{ opacity: fadeIn }} />
    </div>
  )
}
