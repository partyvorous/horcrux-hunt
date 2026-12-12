import { ClockIcon } from '../../components/icons'
import { cx } from '../../components/ui'
import type { WaitInfo } from '../../lib/types'

/** "2 serving, 1 waiting" (or nothing at all when nobody is there). */
function crowd(wait: WaitInfo): string {
  const parts: string[] = []
  if (wait.serving > 0) parts.push(`${wait.serving} serving`)
  if (wait.waiting > 0) parts.push(`${wait.waiting} waiting`)
  return parts.join(', ')
}

/**
 * The wait at a location for a team arriving now, for teams holding the wait-time power.
 * `compact` is the short form for a collapsed row: "~12 min wait".
 * Nothing is rendered for a team without the power (the server sends it nothing).
 */
export function WaitChip({ wait, compact = false, className }: { wait: WaitInfo | null | undefined; compact?: boolean; className?: string }) {
  if (!wait) return null
  const none = wait.minutes <= 0
  const tone = none
    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-400'
    : wait.minutes <= 10
      ? 'border-gold-400/35 bg-gold-400/10 text-gold-300'
      : 'border-amber-warn/40 bg-amber-warn/10 text-amber-warn'
  const detail = compact ? '' : crowd(wait)
  return (
    <span
      className={cx('inline-flex max-w-full items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium tracking-wide', tone, className)}
      title="Estimated wait for a team arriving now"
    >
      <ClockIcon width={12} height={12} className="shrink-0" />
      <span>{none ? 'No wait' : `~${wait.minutes} min wait`}</span>
      {detail && <span className="font-normal opacity-80">· {detail}</span>}
    </span>
  )
}
