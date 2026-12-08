import { cx } from './ui'
import { CrownIcon } from './icons'
import type { RankRow } from '../lib/types'

export function RankList({ rows, showPoints = true }: { rows: RankRow[]; showPoints?: boolean }) {
  return (
    <ol className="space-y-1.5">
      {rows.map((r) => (
        <li
          key={r.team_id}
          className={cx(
            'flex items-center gap-3 rounded-md border px-3 py-2',
            r.is_me ? 'border-gold-400/60 bg-gold-400/10' : 'border-ink-600 bg-ink-900/60',
          )}
        >
          <span className="flex w-7 justify-center font-display text-sm text-parch-300">
            {r.rank === 1 ? <CrownIcon className="text-gold-300" width={18} height={18} /> : r.rank}
          </span>
          <span className={cx('flex-1 truncate text-sm', r.is_me ? 'text-gold-200' : 'text-parch-100')}>
            {r.name}
            {r.is_me && <span className="ml-2 text-[10px] uppercase tracking-widest text-gold-400">you</span>}
          </span>
          {showPoints && <span className="font-display text-base text-parch-50">{r.points}</span>}
        </li>
      ))}
    </ol>
  )
}
