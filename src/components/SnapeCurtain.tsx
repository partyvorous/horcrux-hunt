import type { CSSProperties } from 'react'

/**
 * A small window hung with velvet curtains. Behind them stands a pale figure in black with long dark
 * hair. Most of the time the curtains are drawn; while the team is being checked for togetherness
 * they part and he peeps out, eyes flicking from side to side.
 */
export function SnapeCurtain({
  peeking,
  style,
  openness,
  t = 0,
}: {
  peeking: boolean
  style?: CSSProperties
  /** 0 (drawn) to 1 (parted): when given, the picture is driven by this and t, not by CSS transitions (for video frames) */
  openness?: number
  t?: number
}) {
  const driven = openness !== undefined
  const o = openness ?? 0
  const frozen = (extra: CSSProperties): CSSProperties | undefined => (driven ? { transition: 'none', animation: 'none', ...extra } : undefined)
  return (
    <div
      className="snape-window"
      data-peek={peeking}
      style={{ ...style, ...(driven ? { filter: o > 0.02 ? `drop-shadow(0 0 ${7 * o}px rgba(231,185,90,${0.7 * o}))` : 'none', transition: 'none' } : {}) }}
      role="img"
      aria-label={peeking ? 'Someone is watching: checking that your team is together' : 'A curtain, drawn'}
    >
      <svg viewBox="0 0 56 68" width="100%" height="100%" aria-hidden="true">
        <defs>
          <linearGradient id="snape-velvet" x1="0" x2="0.3" y1="0" y2="0" spreadMethod="repeat">
            <stop offset="0" stopColor="#3a0912" />
            <stop offset="0.5" stopColor="#8f202f" />
            <stop offset="1" stopColor="#3a0912" />
          </linearGradient>
          <linearGradient id="snape-gold" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#f0d78a" />
            <stop offset="1" stopColor="#a67c28" />
          </linearGradient>
          <radialGradient id="snape-glow" cx="0.5" cy="0.45" r="0.6">
            <stop offset="0" stopColor="#e7b95a" stopOpacity="0.55" />
            <stop offset="1" stopColor="#e7b95a" stopOpacity="0" />
          </radialGradient>
          <clipPath id="snape-clip">
            <rect x="1.5" y="1.5" width="53" height="65" rx="5" />
          </clipPath>
        </defs>

        <rect x="1.5" y="1.5" width="53" height="65" rx="5" fill="#080a12" />
        <g clipPath="url(#snape-clip)">
          <rect x="0" y="0" width="56" height="68" fill="url(#snape-glow)" className="snape-light" style={frozen({ opacity: o })} />

          {/* the figure */}
          <g className="snape-figure" style={frozen({ transform: `translateY(${12 * (1 - o)}px) rotate(${-3 * o}deg) scale(${0.94 + 0.06 * o})` })}>
            <path d="M14 19C12 38 14 52 18 57H38C42 52 44 38 42 19C40 8 16 8 14 19Z" fill="#0b0b0f" />
            <path d="M4 70C6 55 17 50 28 50S50 55 52 70Z" fill="#09090d" />
            <rect x="24" y="43" width="8" height="9" fill="#d6c6a4" />
            <path d="M21 51L28 62L35 51" fill="none" stroke="#1d1d28" strokeWidth="1.2" />
            <g fill="#2b2b38">
              <circle cx="28" cy="58" r="0.7" />
              <circle cx="28" cy="61" r="0.7" />
              <circle cx="28" cy="64" r="0.7" />
            </g>
            <ellipse cx="28" cy="30" rx="10" ry="13" fill="#e9ddc4" />
            <path d="M17.5 23C19 12 37 12 38.5 23C34 18 22 18 17.5 23Z" fill="#0b0b0f" />
            <path d="M17.5 22C15.5 34 17 44 20.5 49L21.5 29Z" fill="#0b0b0f" />
            <path d="M38.5 22C40.5 34 39 44 35.5 49L34.5 29Z" fill="#0b0b0f" />
            <path d="M21.5 26.2L26 27.2M34.5 26.2L30 27.2" stroke="#1b1b1b" strokeWidth="1" strokeLinecap="round" />
            <g className="snape-eyes" fill="#121212" style={frozen({ transform: `translateX(${Math.sin(t * Math.PI * 0.833) * 1.1 * o}px)` })}>
              <ellipse cx="24" cy="30" rx="1.5" ry="1.15" />
              <ellipse cx="32" cy="30" rx="1.5" ry="1.15" />
            </g>
            <path d="M28 31.5L26.6 38.2L29.2 38.6" fill="none" stroke="#b5a585" strokeWidth="0.9" strokeLinecap="round" />
            <path d="M24.5 42.4Q28 41.2 31.5 42.4" fill="none" stroke="#8a6f66" strokeWidth="0.9" strokeLinecap="round" />
          </g>

          {/* the curtains */}
          <g className="snape-curtain snape-curtain-l" style={frozen({ transform: `translateX(${-17 * o}px)` })}>
            <rect x="-1" y="0" width="30" height="68" fill="url(#snape-velvet)" />
            <path d="M28.5 0V68" stroke="#2a060c" strokeWidth="1.2" />
          </g>
          <g className="snape-curtain snape-curtain-r" style={frozen({ transform: `translateX(${17 * o}px)` })}>
            <rect x="27" y="0" width="30" height="68" fill="url(#snape-velvet)" />
            <path d="M27.5 0V68" stroke="#2a060c" strokeWidth="1.2" />
          </g>
        </g>

        {/* the rod and the window frame */}
        <rect x="0" y="0.5" width="56" height="3.6" rx="1.8" fill="url(#snape-gold)" />
        <circle cx="2" cy="2.3" r="2.3" fill="url(#snape-gold)" />
        <circle cx="54" cy="2.3" r="2.3" fill="url(#snape-gold)" />
        <rect x="1.5" y="1.5" width="53" height="65" rx="5" fill="none" stroke="#b08a34" strokeOpacity="0.7" strokeWidth="1" />
      </svg>
    </div>
  )
}
