/** Simple angular rune-like marks, drawn as strokes in a 10 x 14 box. Decorative, not a real alphabet. */
const MARKS = [
  'M5 1v12M5 3l4 3M5 7l4 3',
  'M2 1v12M2 1l6 4-6 4',
  'M2 1l6 6-6 6M8 1l-6 6 6 6',
  'M5 1v12M1 5l4 3 4-3',
  'M2 13V1l6 5-6 5',
  'M5 1l4 6-4 6-4-6z',
  'M2 1v12M8 1v12M2 4l6 6',
  'M1 13l4-12 4 12M2.5 9h5',
]

function ring(rem: number, radius: number, count: number, offset = 0) {
  const out: { x: number; y: number; deg: number; mark: string }[] = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + offset
    out.push({
      x: 100 + Math.cos(a) * radius,
      y: 100 + Math.sin(a) * radius,
      deg: (a * 180) / Math.PI + 90,
      mark: MARKS[(i * 3 + rem) % MARKS.length],
    })
  }
  return out
}

/** Two counter-rotating rings of marks, to sit behind or around an emblem. Sized to its container. */
export function RuneCircle({
  className = '',
  tone = '#c9a24b',
  bold = false,
}: {
  className?: string
  tone?: string
  /** heavier strokes, for rings drawn small */
  bold?: boolean
}) {
  const k = bold ? 2.6 : 1
  const glyphs = ring(1, 82, 16)
  const inner = ring(2, 60, 10, 0.2)
  const ticks = Array.from({ length: 72 }, (_, i) => i)
  return (
    <div className={`pointer-events-none ${className.includes('absolute') ? '' : 'relative'} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 200 200" className="animate-rune-cw absolute inset-0 h-full w-full" fill="none" stroke={tone}>
        <circle cx="100" cy="100" r="97" strokeWidth={0.8 * k} opacity="0.8" />
        <circle cx="100" cy="100" r="92" strokeWidth={0.4 * k} opacity="0.6" strokeDasharray="1.5 2.5" />
        <circle cx="100" cy="100" r="72" strokeWidth={0.6 * k} opacity="0.7" />
        {ticks.map((i) => (
          <line
            key={i}
            x1="100"
            y1="3"
            x2="100"
            y2={i % 6 === 0 ? 10 : 6}
            strokeWidth={(i % 6 === 0 ? 0.9 : 0.5) * k}
            opacity="0.75"
            transform={`rotate(${i * 5} 100 100)`}
          />
        ))}
        {glyphs.map((g, i) => (
          <path
            key={i}
            d={g.mark}
            strokeWidth={1.1 * k}
            strokeLinecap="round"
            strokeLinejoin="round"
            transform={`translate(${g.x - 5} ${g.y - 7}) rotate(${g.deg - 90} 5 7)`}
          />
        ))}
      </svg>
      <svg viewBox="0 0 200 200" className="animate-rune-ccw absolute inset-0 h-full w-full" fill="none" stroke={tone}>
        <circle cx="100" cy="100" r="54" strokeWidth={0.6 * k} opacity="0.7" />
        <path d="M100 38 108 92 162 100 108 108 100 162 92 108 38 100 92 92z" strokeWidth={0.7 * k} opacity="0.55" />
        {inner.map((g, i) => (
          <path
            key={i}
            d={g.mark}
            strokeWidth={0.9 * k}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.85"
            transform={`translate(${g.x - 5} ${g.y - 7}) scale(0.9) rotate(${g.deg - 90} 5 7)`}
          />
        ))}
      </svg>
    </div>
  )
}
