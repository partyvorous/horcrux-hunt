import type { ReactNode } from 'react'
import { PowerEmblem, PowerGem, powerColor } from './PowerEmblem'
import { Candle, Emblem } from './ui'
import type { PowerRow } from '../lib/types'

// candles hang above the stage like the ceiling of the Great Hall: [left %, drop rem, body rem, delay s]
const CEILING: [number, number, number, number][] = [
  [3, 0.4, 3.2, 0], [9, 2.4, 2.0, 1.2], [15, 0.8, 3.6, 0.6], [22, 3.0, 1.8, 2.1], [29, 0.2, 2.8, 1.5],
  [36, 2.0, 2.4, 0.3], [44, 0.6, 3.4, 2.4], [52, 2.6, 1.9, 0.9], [60, 0.3, 3.0, 1.8], [67, 2.2, 2.2, 0.5],
  [74, 0.7, 3.5, 2.7], [82, 2.8, 2.0, 1.1], [89, 0.4, 3.1, 0.2], [96, 2.0, 2.6, 1.9],
]

function CeilingCandles() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[8.5rem]" aria-hidden="true">
      {CEILING.map(([left, drop, body, delay], i) => (
        <div
          key={i}
          className="animate-candle-bob absolute"
          style={{ left: `${left}%`, top: `${drop}rem`, animationDelay: `${delay}s`, animationDuration: `${6 + (i % 4)}s` }}
        >
          <Candle body={body} delay={delay} />
        </div>
      ))}
    </div>
  )
}

/** The dark hall the powers are shown in. */
export function StageFrame({ children }: { children: ReactNode }) {
  return (
    <div className="frame relative overflow-hidden rounded-xl bg-ink-950/70">
      <CeilingCandles />
      {children}
    </div>
  )
}

/** Before the first power: the market is veiled. */
export function VeiledStage({ title = 'The market is veiled.', note }: { title?: string; note?: string }) {
  return (
    <section className="relative flex min-h-[40rem] flex-col items-center justify-center gap-[1rem] px-[2rem] pb-[2rem] pt-[6rem] text-center">
      <span className="drop-shadow-[0_0_18px_rgba(220,192,120,0.5)]">
        <Emblem size={96} />
      </span>
      <p className="gold-text font-serif text-[2.6rem] italic">{title}</p>
      {note && <p className="max-w-[34rem] text-[1.1rem] text-parch-300">{note}</p>}
    </section>
  )
}

export type StageOutcome =
  | { kind: 'sold'; id: string; team: string; price: number }
  | { kind: 'unsold' }
  | null

/**
 * One power at centre stage, in the manner of the Doomsday stone reveal: a faceted gem in the power's
 * own colour, a glowing name, its description, and once settled, the team that took it and the points
 * (or that nobody did).
 */
export function AuctionStage({ power, outcome }: { power: PowerRow; outcome: StageOutcome }) {
  const color = powerColor(power.key, power.color)
  const sold = outcome?.kind === 'sold' ? outcome : null
  return (
    <section
      key={power.id}
      className="relative flex min-h-[40rem] flex-col items-center justify-center gap-[0.9rem] px-[2rem] pb-[2rem] pt-[6rem] text-center"
      style={{ ['--power' as string]: color }}
    >
      {/* the stage takes on the power's colour */}
      <div
        className="pointer-events-none absolute inset-0 -z-0"
        style={{
          background:
            'radial-gradient(circle at 50% 38%, color-mix(in srgb, var(--power) 30%, transparent), transparent 58%), radial-gradient(ellipse 80% 40% at 50% 112%, rgba(224,160,70,0.16), transparent 70%)',
        }}
      />

      <div className="relative flex items-center justify-center">
        {sold && (
          <div key={`rings-${sold.id}`} className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0">
            {[0, 0.6, 1.2].map((d) => (
              <span
                key={d}
                className="animate-ring-out absolute rounded-full border-2"
                style={{
                  width: '12rem',
                  height: '12rem',
                  left: '-6rem',
                  top: '-6rem',
                  borderColor: color,
                  boxShadow: `0 0 2rem ${color}, inset 0 0 2rem ${color}`,
                  animationDelay: `${d}s`,
                }}
              />
            ))}
          </div>
        )}
        <div className="animate-gem-in">
          <PowerGem kind={power.key} color={power.color} rem={11} pulse />
        </div>
      </div>

      <h2
        className="animate-title-in relative mt-[0.4rem] font-display text-[3.4rem] font-bold uppercase leading-none"
        style={{ color, textShadow: `0 0 2.4rem ${color}` }}
      >
        {power.name}
      </h2>

      <div
        className="animate-rise relative max-w-[44rem] rounded-xl bg-ink-950/70 px-[1.6rem] py-[1rem] backdrop-blur-sm"
        style={{ animationDelay: '0.8s', border: `1px solid color-mix(in srgb, ${color} 60%, transparent)` }}
      >
        <p className="font-serif text-[1.55rem] italic leading-snug text-parch-50">{power.description}</p>
      </div>

      {/* the space is always reserved, so nothing above moves when the outcome lands */}
      <div className="relative mt-[0.4rem] flex min-h-[7.6rem] flex-col items-center justify-start gap-[0.6rem]">
        {sold && (
          <div key={sold.id} className="flex flex-col items-center gap-[0.6rem]">
            <div
              className="animate-flare pointer-events-none fixed inset-0 z-50"
              style={{ background: `radial-gradient(circle at 50% 40%, color-mix(in srgb, ${color} 55%, white), transparent 60%)` }}
            />
            <p className="animate-status-in font-display text-[0.95rem] uppercase text-parch-50">Sold to</p>
            <p
              className="animate-title-in rounded-full px-[2.2rem] py-[0.4rem] font-display text-[2.4rem] font-bold uppercase leading-tight text-ink-950"
              style={{ background: color, boxShadow: `0 0 2.2rem ${color}`, animationDelay: '0.15s' }}
            >
              {sold.team}
            </p>
            <p className="animate-rise font-serif text-[1.8rem] italic text-parch-50" style={{ animationDelay: '0.9s' }}>
              for{' '}
              <span className="not-italic" style={{ color, textShadow: `0 0 1.2rem ${color}` }}>
                {sold.price}
              </span>{' '}
              points
            </p>
          </div>
        )}
        {outcome?.kind === 'unsold' && (
          <p className="animate-rise font-serif text-[2rem] italic text-parch-300">No team took this one.</p>
        )}
      </div>
    </section>
  )
}

export interface ResultRow {
  power: PowerRow
  buyers: { team: string; price: number }[]
}

/** When the auction is over: every power and who took it. */
export function AuctionResults({ rows }: { rows: ResultRow[] }) {
  const spent = rows.reduce((n, r) => n + r.buyers.reduce((m, b) => m + b.price, 0), 0)
  return (
    <section className="relative space-y-[1.2rem] px-[2rem] pb-[2rem] pt-[6.4rem]">
      <div className="text-center">
        <p className="gold-text font-serif text-[2.2rem] italic">The auction is complete.</p>
        <p className="text-[0.95rem] text-parch-300">{spent} points spent</p>
      </div>
      <div className="rule" />
      <ul className="grid gap-[0.9rem] sm:grid-cols-2">
        {rows.map(({ power, buyers }) => (
          <li
            key={power.id}
            className="flex items-center gap-[1.1rem] rounded-xl border border-ink-600 bg-ink-850/90 px-[1rem] py-[0.8rem]"
          >
            <PowerEmblem kind={power.key} color={power.is_custom ? power.color : null} rem={3.4} runes />
            <div className="min-w-0 flex-1 space-y-[0.3rem]">
              <h3 className="gold-text font-display text-[1.1rem] uppercase leading-tight tracking-[0.08em]">{power.name}</h3>
              {buyers.length === 0 && <p className="text-[0.95rem] italic text-parch-500">Unclaimed</p>}
              {buyers.map((b) => (
                <p key={b.team} className="flex items-baseline gap-[0.6rem] text-[1rem]">
                  <span className="truncate text-parch-50">{b.team}</span>
                  <span className="min-w-[1rem] flex-1 translate-y-[-0.25rem] border-b border-dotted border-gold-400/35" />
                  <span className="shrink-0 font-display text-gold-200">{b.price}</span>
                </p>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
