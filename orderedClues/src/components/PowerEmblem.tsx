import { BoltIcon, EyeIcon, FlameIcon, ForwardIcon, GemIcon, HourglassIcon, SkullIcon, SnowIcon, UnlockIcon } from './icons'
import type { BuiltinPowerKey } from '../lib/types'
import { RuneCircle } from './Runes'

export const ICONS: Record<BuiltinPowerKey, typeof BoltIcon> = {
  early_unlock: UnlockIcon,
  free_hint: FlameIcon,
  snatch: BoltIcon,
  freeze: SnowIcon,
  skip_queue: ForwardIcon,
  death_eaters: SkullIcon,
  head_start: HourglassIcon,
  wait_times: EyeIcon,
}

/** A power's icon: its own for the built-in powers, a faceted gem for the ones the control room made. */
export function powerIcon(kind: string): typeof BoltIcon {
  return ICONS[kind as BuiltinPowerKey] ?? GemIcon
}

/** A power's emblem: its icon in a gold-ringed medallion. Sized in rem so it scales with the screen. */
export function PowerEmblem({
  kind,
  color,
  rem = 6,
  glow = false,
  runes = false,
}: {
  kind: string
  /** the stone colour of a custom power; the built-in powers keep their gold */
  color?: string | null
  rem?: number
  glow?: boolean
  /** a slowly turning ring of runes around the medallion */
  runes?: boolean
}) {
  const Icon = powerIcon(kind)
  const tint = color && /^#[0-9a-f]{6}$/i.test(color) ? color : null
  const medallion = (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded-full border-2 ${tint ? '' : 'border-gold-400/70 text-gold-300'}`}
      style={{
        width: `${rem}rem`,
        height: `${rem}rem`,
        background: 'radial-gradient(circle at 35% 28%, #1c2234 0%, #0b0e17 70%)',
        ...(tint
          ? {
              color: tint,
              borderColor: `color-mix(in srgb, ${tint} 75%, transparent)`,
              boxShadow: glow
                ? `0 0 0 0.4rem color-mix(in srgb, ${tint} 14%, transparent), 0 0 4rem 0.8rem color-mix(in srgb, ${tint} 40%, transparent), inset 0 0 1.6rem color-mix(in srgb, ${tint} 30%, transparent)`
                : `inset 0 0 0.9rem color-mix(in srgb, ${tint} 22%, transparent), 0 0 1.2rem color-mix(in srgb, ${tint} 16%, transparent)`,
            }
          : {
              boxShadow: glow
                ? '0 0 0 0.4rem rgba(201,162,75,0.12), 0 0 4rem 0.8rem rgba(201,162,75,0.4), inset 0 0 1.6rem rgba(201,162,75,0.3)'
                : 'inset 0 0 0.9rem rgba(201,162,75,0.2), 0 0 1.2rem rgba(201,162,75,0.12)',
            }),
      }}
    >
      <div
        className={`absolute inset-[7%] rounded-full border ${tint ? '' : 'border-gold-400/30'}`}
        style={tint ? { borderColor: `color-mix(in srgb, ${tint} 35%, transparent)` } : undefined}
      />
      <Icon
        style={{
          width: `${rem * 0.5}rem`,
          height: `${rem * 0.5}rem`,
          filter: tint
            ? `drop-shadow(0 0 0.5rem color-mix(in srgb, ${tint} 70%, transparent))`
            : 'drop-shadow(0 0 0.5rem rgba(220,192,120,0.65))',
        }}
        strokeWidth={1.4}
      />
    </div>
  )
  if (!runes) return medallion
  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: `${rem * 1.5}rem`, height: `${rem * 1.5}rem` }}>
      <RuneCircle className="absolute inset-0" bold />
      {medallion}
    </div>
  )
}

/** Each power glows in its own colour, the way each stone does. */
export const POWER_COLORS: Record<BuiltinPowerKey, string> = {
  early_unlock: '#4aa8ff',
  free_hint: '#ffd23f',
  snatch: '#b45cff',
  freeze: '#6fe3ff',
  skip_queue: '#37e07f',
  death_eaters: '#ff3b4a',
  head_start: '#ff9a2e',
  wait_times: '#e8c26a',
}

/** The glowing colour of a power: its own stone for a custom power, else the built-in colour. */
export function powerColor(kind: string, color?: string | null): string {
  if (color && /^#[0-9a-f]{6}$/i.test(color)) return color
  return POWER_COLORS[kind as BuiltinPowerKey] ?? '#c9a24b'
}

/** A faceted gem in the power's colour with its icon engraved in white. Sized in rem. */
export function PowerGem({
  kind,
  color,
  rem = 14,
  pulse = false,
}: {
  kind: string
  /** the stone colour of a custom power */
  color?: string | null
  rem?: number
  pulse?: boolean
}) {
  const Icon = powerIcon(kind)
  return (
    <div className="relative" style={{ width: `${rem}rem`, height: `${rem}rem`, ['--power' as string]: powerColor(kind, color) }}>
      <svg className={`power-gem ${pulse ? 'pulse' : ''}`} viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true">
        <polygon className="pg-body" points="50,4 90,27 90,73 50,96 10,73 10,27" />
        <polygon className="pg-top" points="50,4 90,27 50,50 10,27" />
        <polygon className="pg-left" points="10,27 50,50 10,73" />
        <polygon className="pg-right" points="90,27 50,50 90,73" />
        <polygon className="pg-bottom" points="50,50 90,73 50,96 10,73" />
        <polygon className="pg-shine" points="50,12 70,24 50,38 30,24" />
        <polygon className="pg-edge" points="50,4 90,27 90,73 50,96 10,73 10,27" />
      </svg>
      <div
        className="absolute inset-0 flex items-center justify-center text-white"
        style={{ filter: 'drop-shadow(0 0 0.5rem rgba(255,255,255,0.75))' }}
      >
        <Icon style={{ width: `${rem * 0.34}rem`, height: `${rem * 0.34}rem` }} strokeWidth={1.6} />
      </div>
    </div>
  )
}
