/** Small tools for an animation that is a pure function of time: the same t always draws the same picture. */
export const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)
/** 0..1 progress of t between a and b */
export const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a))
export const ease = (x: number) => x * x * (3 - 2 * x)
export const easeOut = (x: number) => 1 - (1 - x) ** 3
export const easeIn = (x: number) => x * x * x
export const lerp = (a: number, b: number, x: number) => a + (b - a) * x

/** opacity that rises over [a,b] and falls over [c,d] */
export const window4 = (t: number, a: number, b: number, c: number, d: number) => ease(seg(t, a, b)) * (1 - ease(seg(t, c, d)))

/** a small seeded random number generator, so "random" scatter is the same every frame */
export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let r = Math.imul(s ^ (s >>> 15), 1 | s)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

/** the seven vessels, in the order they were made */
export const VESSELS = [
  { name: 'The Diary', color: '#4aa8ff' },
  { name: 'The Ring', color: '#ffd23f' },
  { name: 'The Locket', color: '#37e07f' },
  { name: 'The Cup', color: '#ff9a2e' },
  { name: 'The Diadem', color: '#b45cff' },
  { name: 'The Serpent', color: '#6fe3ff' },
  { name: 'The Scar', color: '#ff3b4a' },
] as const

export const TOTAL_SECONDS = 182

/** where each of the 49 echoes lies on the map (stage units, em) */
export function echoSpots() {
  const r = rng(49)
  return Array.from({ length: 49 }, () => ({ x: (r() - 0.5) * 66, y: (r() - 0.5) * 24 - 1 }))
}

/** the vessels' small emblems, drawn in a 48-unit box */
export const VESSEL_PATHS: Record<number, string> = {
  0: 'M14 9 H33 Q35 9 35 11 V37 Q35 39 33 39 H14 Q12 39 12 37 V11 Q12 9 14 9Z M17 9 V39 M22 16 H30 M22 21 H30 M22 26 H27',
  1: 'M24 18 m-12 0 a12 12 0 1 0 24 0 a12 12 0 1 0 -24 0 M24 6 L29 12 L24 18 L19 12Z',
  2: 'M24 14 C14 14 12 30 24 40 C36 30 34 14 24 14Z M24 14 C24 8 24 6 24 4 M24 24 C21 24 21 28 24 30 C27 28 27 24 24 24',
  3: 'M12 8 H36 C36 24 31 30 24 30 C17 30 12 24 12 8Z M24 30 V38 M15 42 H33 M12 14 H36',
  4: 'M8 36 Q24 14 40 36 M14 28 L12 20 M24 22 L24 12 M34 28 L36 20 M24 8 L26 12 L24 16 L22 12Z',
  5: 'M32 8 C14 10 34 24 18 30 C10 33 16 42 30 40 C36 39 36 34 31 34 M32 8 L38 6 L36 12Z',
  6: 'M28 4 L16 26 H24 L20 44 L34 20 H26Z',
}
