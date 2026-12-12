import { STONE_SWATCHES } from '../lib/powerStyle'
import { cx } from './ui'

/** Pick the colour of a power's stone: a few jewel-tone swatches, or any colour from the picker. */
export function StoneColorPicker({
  value,
  onChange,
  label = 'Stone colour',
}: {
  value: string
  onChange: (hex: string) => void
  label?: string
}) {
  const current = value.toLowerCase()
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      {STONE_SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`${label} ${c}`}
          aria-pressed={current === c}
          onClick={() => onChange(c)}
          className={cx(
            'h-7 w-7 rounded-full border-2 transition-transform',
            current === c ? 'scale-110 border-parch-50' : 'border-ink-600 hover:scale-105',
          )}
          style={{ background: c, boxShadow: current === c ? `0 0 12px ${c}` : undefined }}
        />
      ))}
      <label className="flex items-center gap-1.5 text-xs text-parch-500">
        <input
          type="color"
          value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#c9a24b'}
          onChange={(e) => onChange(e.target.value)}
          aria-label={`${label}, any colour`}
          className="h-7 w-9 cursor-pointer rounded border border-ink-600 bg-ink-900 p-0.5"
        />
        any colour
      </label>
    </div>
  )
}
