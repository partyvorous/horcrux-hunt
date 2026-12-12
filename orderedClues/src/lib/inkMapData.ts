/**
 * The ink map is drawn from our own label-free geometry: the whole of Bengaluru cut into tiles
 * (public/city/{z}/{x}/{y}.json plus public/city/index.json, built from OpenStreetMap data by
 * scripts/build-city-tiles.py). Three tile levels keep it light: zoomed out the map loads a few
 * coarse tiles, zoomed in it loads only the detailed tiles on screen.
 * Coordinates are stored as 1e-5 degree integers, delta-encoded, and expanded here to normalised
 * web-mercator (0..1) for fast drawing.
 */
import type { MapArea } from './mapConfig'

export interface Feature {
  pts: Float64Array // [x0, y0, x1, y1, ...] in 0..1 world space
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface InkData {
  roads: [Feature[], Feature[], Feature[]] // major, minor, paths and service
  buildings: Feature[]
  green: Feature[][]
  water: Feature[][]
}

export const mercX = (lng: number) => (lng + 180) / 360
export const mercY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180)
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)
}

export function unprojectLat(my: number) {
  const n = Math.PI * (1 - 2 * my)
  return (180 / Math.PI) * Math.atan(Math.sinh(n))
}

/** The rectangle of ground a view shows. */
export function viewBounds(view: { lat: number; lng: number; z: number }, w: number, h: number): MapArea {
  const scale = 256 * 2 ** view.z
  const cx = mercX(view.lng) * scale
  const cy = mercY(view.lat) * scale
  return {
    north: unprojectLat((cy - h / 2) / scale),
    south: unprojectLat((cy + h / 2) / scale),
    west: ((cx - w / 2) / scale) * 360 - 180,
    east: ((cx + w / 2) / scale) * 360 - 180,
  }
}

function decode(enc: number[]): Feature {
  const n = enc.length / 2
  const pts = new Float64Array(n * 2)
  let lat = enc[0]
  let lng = enc[1]
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < n; i++) {
    if (i > 0) {
      lat += enc[i * 2]
      lng += enc[i * 2 + 1]
    }
    const x = mercX(lng / 1e5)
    const y = mercY(lat / 1e5)
    pts[i * 2] = x
    pts[i * 2 + 1] = y
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  return { pts, minX, minY, maxX, maxY }
}

interface Raw {
  roads: [number, number[]][]
  buildings: number[][]
  green: number[][][]
  water: number[][][]
}

function expand(raw: Raw): InkData {
  const roads: InkData['roads'] = [[], [], []]
  for (const [cls, enc] of raw.roads) roads[cls].push(decode(enc))
  return {
    roads,
    buildings: raw.buildings.map(decode),
    green: raw.green.map((rings) => rings.map(decode)),
    water: raw.water.map((rings) => rings.map(decode)),
  }
}

/** Tile levels: coarse for the whole city, medium for districts, fine for streets and buildings. */
export const TILE_ZOOMS = [10, 12, 14] as const
export type TileZoom = (typeof TILE_ZOOMS)[number]

/** Which tile level suits a map zoom. */
export function tierFor(zoom: number): TileZoom {
  return zoom < 12 ? 10 : zoom < 14.4 ? 12 : 14
}

const tileKey = (z: number, x: number, y: number) => `${z}/${x}/${y}`

let index: Promise<Set<string>> | null = null

/** The tiles that exist, so the map never asks for one that was not downloaded. */
export function loadCityIndex(): Promise<Set<string>> {
  index ??= fetch('/city/index.json')
    .then((r) => {
      if (!r.ok) throw new Error('The map of Bengaluru has not been downloaded yet.')
      return r.json() as Promise<{ tiles: string[] }>
    })
    .then((j) => new Set(j.tiles))
    .catch((e: unknown) => {
      index = null
      throw e instanceof Error ? e : new Error('The map drawing could not be loaded.')
    })
  return index
}

const EMPTY: InkData = { roads: [[], [], []], buildings: [], green: [], water: [] }
/** loaded tiles, and the requests still in flight */
const tiles = new Map<string, InkData>()
const pending = new Map<string, Promise<void>>()

/** Every tile of a level that touches a rectangle of world space (0..1), limited to the existing ones. */
export function tilesInView(
  z: number,
  box: { x0: number; x1: number; y0: number; y1: number },
  exists: Set<string>,
): string[] {
  const n = 2 ** z
  const clampT = (v: number) => Math.min(Math.max(Math.floor(v * n), 0), n - 1)
  const keys: string[] = []
  for (let x = clampT(box.x0); x <= clampT(box.x1); x++) {
    for (let y = clampT(box.y0); y <= clampT(box.y1); y++) {
      const k = tileKey(z, x, y)
      if (exists.has(k)) keys.push(k)
    }
  }
  return keys
}

export const isLoaded = (key: string) => tiles.has(key)

/** Fetches a tile once; resolves when it is in the cache (a tile that fails stays empty). */
export function requestTile(key: string): Promise<void> {
  if (tiles.has(key)) return Promise.resolve()
  let p = pending.get(key)
  if (!p) {
    p = fetch(`/city/${key}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Raw>) : null))
      .then((raw) => {
        tiles.set(key, raw ? expand(raw) : EMPTY)
      })
      .catch(() => {
        tiles.set(key, EMPTY)
      })
      .finally(() => pending.delete(key))
    pending.set(key, p)
  }
  return p
}

// push(...big) can overflow the call stack on dense tiles
function append<T>(into: T[], from: T[]) {
  for (const item of from) into.push(item)
}

/** One drawing set from several loaded tiles. */
export function mergeTiles(keys: string[]): InkData {
  const out: InkData = { roads: [[], [], []], buildings: [], green: [], water: [] }
  for (const k of keys) {
    const t = tiles.get(k)
    if (!t) continue
    for (let c = 0; c < 3; c++) append(out.roads[c], t.roads[c])
    append(out.buildings, t.buildings)
    append(out.green, t.green)
    append(out.water, t.water)
  }
  return out
}
