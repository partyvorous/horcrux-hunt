/** A real minus sign, which reads better than a hyphen in front of a number. */
const MINUS = '−'

/** "+20", "−20" or "0": a number of points with its sign spelled out. */
export function formatSigned(n: number): string {
  if (n > 0) return `+${n}`
  if (n < 0) return `${MINUS}${Math.abs(n)}`
  return '0'
}

/** "20 points", "1 point", "−20 points": a number of points in words, with a real minus sign when negative. */
export function pointsWord(n: number): string {
  const abs = Math.abs(n)
  const body = `${abs} ${abs === 1 ? 'point' : 'points'}`
  return n < 0 ? `${MINUS}${body}` : body
}

/** The lowest and highest number of points a volunteer may enter when completing a stage (same limits as the server). */
export const MIN_AWARD = -1000
export const MAX_AWARD = 10000

/**
 * Reads what a volunteer typed as a whole number of points. Phones put a typographic minus (−, –, —)
 * where a hyphen was meant, so those are accepted too. Returns null when it is not a whole number.
 */
export function parseAward(text: string): number | null {
  const t = text.trim().replace(/[−–—‒]/g, '-')
  if (!/^[+-]?\d+$/.test(t)) return null
  const n = Number(t)
  return Number.isSafeInteger(n) ? n : null
}
