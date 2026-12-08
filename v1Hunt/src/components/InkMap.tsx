import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode, WheelEvent } from 'react'
import { isLoaded, loadCityIndex, mercX, mercY, mergeTiles, requestTile, tierFor, tilesInView, unprojectLat, viewBounds } from '../lib/inkMapData'
import type { Feature, InkData, TileZoom } from '../lib/inkMapData'
import { CITY_BOUNDS, MAP_MAX_ZOOM } from '../lib/mapConfig'
import type { MapArea } from '../lib/mapConfig'

const INK = '42,26,11'
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

export interface InkView {
  lat: number
  lng: number
  z: number
}
export type ProjectFn = (lat: number, lng: number) => { x: number; y: number }


/** The zoom at which a rectangle just fits the given pixel size. */
function fitZoom(b: MapArea, w: number, h: number) {
  const wx = (mercX(b.east) - mercX(b.west)) * 256
  const wy = (mercY(b.south) - mercY(b.north)) * 256
  return Math.log2(Math.min(w / wx, h / wy))
}

/** A view centred on a rectangle, with a little paper around it. */
function fitView(b: MapArea, w: number, h: number): InkView {
  return {
    lat: unprojectLat((mercY(b.south) + mercY(b.north)) / 2),
    lng: (b.west + b.east) / 2,
    z: clamp(fitZoom(b, w, h) - 0.1, 6, MAP_MAX_ZOOM),
  }
}

// ---------------------------------------------------------------- patterns
function makePattern(ctx: CanvasRenderingContext2D, kind: 'trees' | 'waves'): CanvasPattern | null {
  const size = kind === 'trees' ? 44 : 36
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  if (!g) return null
  g.strokeStyle = `rgba(${INK},0.62)`
  g.lineWidth = 1.6
  g.lineCap = 'round'
  if (kind === 'trees') {
    // little scalloped tree crowns, as drawn in the film's gardens
    const crown = (x: number, y: number, r: number) => {
      g.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const nx = x + Math.cos(a) * r
        const ny = y + Math.sin(a) * r
        g.arc(nx, ny, r * 0.55, a + Math.PI * 0.5, a + Math.PI * 1.5, false)
      }
      g.stroke()
    }
    crown(11, 12, 5)
    crown(33, 30, 5.5)
    g.beginPath()
    g.arc(32, 8, 1.4, 0, Math.PI * 2)
    g.arc(10, 33, 1.4, 0, Math.PI * 2)
    g.stroke()
  } else {
    g.beginPath()
    for (const y of [10, 26]) {
      g.moveTo(2, y)
      g.bezierCurveTo(8, y - 5, 14, y + 5, 20, y)
      g.bezierCurveTo(26, y - 5, 30, y + 5, 34, y)
    }
    g.stroke()
  }
  const p = ctx.createPattern(c, 'repeat')
  p?.setTransform(new DOMMatrix().scale(0.5))
  return p
}

// ---------------------------------------------------------------- drawing
interface Frame {
  scale: number
  tlx: number
  tly: number
  vx0: number
  vx1: number
  vy0: number
  vy1: number
}

function visible(f: Feature, fr: Frame) {
  return f.maxX >= fr.vx0 && f.minX <= fr.vx1 && f.maxY >= fr.vy0 && f.minY <= fr.vy1
}

function trace(ctx: CanvasRenderingContext2D, f: Feature, fr: Frame, close: boolean) {
  const p = f.pts
  ctx.moveTo(p[0] * fr.scale - fr.tlx, p[1] * fr.scale - fr.tly)
  for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i] * fr.scale - fr.tlx, p[i + 1] * fr.scale - fr.tly)
  if (close) ctx.closePath()
}

function drawMap(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  dpr: number,
  view: InkView,
  data: InkData,
  patterns: { trees: CanvasPattern | null; waves: CanvasPattern | null },
) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  const scale = 256 * 2 ** view.z
  const tlx = mercX(view.lng) * scale - w / 2
  const tly = mercY(view.lat) * scale - h / 2
  const fr: Frame = { scale, tlx, tly, vx0: tlx / scale, vx1: (tlx + w) / scale, vy0: tly / scale, vy1: (tly + h) / scale }
  const k = 2 ** (view.z - 16)

  // gardens and water: a light wash, tiny tree crowns / ripples, and a fine outline
  const area = (list: Feature[][], pattern: CanvasPattern | null, wash: number) => {
    ctx.beginPath()
    for (const rings of list) for (const f of rings) if (visible(f, fr)) trace(ctx, f, fr, true)
    ctx.fillStyle = `rgba(${INK},${wash})`
    ctx.fill('evenodd')
    if (pattern && view.z > 14.6) {
      ctx.fillStyle = pattern
      ctx.fill('evenodd')
    }
    ctx.strokeStyle = `rgba(${INK},0.55)`
    ctx.lineWidth = 0.9
    ctx.stroke()
  }
  area(data.green, patterns.trees, 0.05)
  area(data.water, patterns.waves, 0.12)

  // buildings: ink wash with a crisp outline
  ctx.beginPath()
  for (const f of data.buildings) {
    if (!visible(f, fr)) continue
    if ((f.maxX - f.minX) * scale < 1.6 && (f.maxY - f.minY) * scale < 1.6) continue
    trace(ctx, f, fr, true)
  }
  ctx.fillStyle = `rgba(${INK},0.14)`
  ctx.fill()
  ctx.strokeStyle = `rgba(${INK},0.62)`
  ctx.lineWidth = clamp(0.5 * k + 0.35, 0.45, 1.1)
  ctx.stroke()

  // streets as corridors: a wide ink stroke with the middle cut out leaves two parallel lines
  const corridor = (list: Feature[], outer: number, line: number) => {
    ctx.beginPath()
    for (const f of list) if (visible(f, fr)) trace(ctx, f, fr, false)
    ctx.globalCompositeOperation = 'source-over'
    ctx.strokeStyle = `rgba(${INK},0.8)`
    ctx.lineWidth = outer
    ctx.stroke()
    return outer - 2 * line
  }
  const cut = (list: Feature[], width: number) => {
    if (width <= 0) return
    ctx.beginPath()
    for (const f of list) if (visible(f, fr)) trace(ctx, f, fr, false)
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineWidth = width
    ctx.strokeStyle = '#000'
    ctx.stroke()
    ctx.globalCompositeOperation = 'source-over'
  }
  const line = clamp(1.1 * k + 0.5, 0.7, 1.7)
  const major = clamp(9 * k, 3.2, 20)
  const minor = clamp(5.6 * k, 2.2, 13)
  const [major0, minor0] = [corridor(data.roads[0], major, line), corridor(data.roads[1], minor, line)]
  cut(data.roads[0], major0)
  cut(data.roads[1], minor0)

  if (view.z > 15.2) {
    ctx.beginPath()
    for (const f of data.roads[2]) if (visible(f, fr)) trace(ctx, f, fr, false)
    ctx.strokeStyle = `rgba(${INK},0.62)`
    ctx.lineWidth = clamp(0.9 * k + 0.2, 0.5, 1.4)
    ctx.setLineDash([3, 3])
    ctx.stroke()
    ctx.setLineDash([])
  }
}

// ---------------------------------------------------------------- component
export function InkMap({
  overlay,
  decor,
  reveal = 1,
  className,
  area = null,
  free = false,
  onView,
}: {
  /** footsteps and anything else positioned in screen space */
  overlay: (api: { project: ProjectFn; zoom: number }) => ReactNode
  /** paper effects drawn above the ink and below the overlay */
  decor?: ReactNode
  /** 0..1, the ink spreading outwards from the centre when the map opens */
  reveal?: number
  className?: string
  /** the hunt area: the map opens on it and stays within it. None means the whole city. */
  area?: MapArea | null
  /** open on the area but allow roaming the whole city (the control room's area picker) */
  free?: boolean
  /** called with the ground the map currently shows */
  onView?: (bounds: MapArea) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ w: 600, h: 400 })
  const [measured, setMeasured] = useState(false)
  const [exists, setExists] = useState<Set<string> | null>(null)
  const [tilesLoaded, setTilesLoaded] = useState(0)
  const [loadError, setLoadError] = useState<string | null>(null)
  const patterns = useRef<{ trees: CanvasPattern | null; waves: CanvasPattern | null } | null>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinchBase = useRef<number | null>(null)
  const tier = useRef<TileZoom | null>(null)
  const merged = useRef<{ key: string; data: InkData } | null>(null)

  // the view refits whenever the hunt area changes, and once the size is known
  const fitTo = area ?? CITY_BOUNDS
  const limits = free ? CITY_BOUNDS : fitTo
  const fitKey = `${fitTo.south},${fitTo.west},${fitTo.north},${fitTo.east}|${measured}`
  const [viewState, setViewState] = useState(() => ({ key: fitKey, view: fitView(fitTo, size.w, size.h) }))
  if (viewState.key !== fitKey) setViewState({ key: fitKey, view: fitView(fitTo, size.w, size.h) })
  const view = viewState.view
  const minZ = Math.max(fitView(limits, size.w, size.h).z - 0.5, 6)

  useEffect(() => {
    loadCityIndex().then(setExists).catch((e: Error) => setLoadError(e.message))
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      setSize({ w: el.clientWidth, h: el.clientHeight })
      setMeasured(true)
    }
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    measure()
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    onView?.(viewBounds(view, size.w, size.h))
  }, [view, size, onView])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || !exists) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = Math.round(size.w * dpr)
    canvas.height = Math.round(size.h * dpr)
    patterns.current ??= { trees: makePattern(ctx, 'trees'), waves: makePattern(ctx, 'waves') }

    // the tiles on screen (plus a margin) at the level that suits this zoom; the previous level
    // stays on the paper until the new one has arrived, so the map never flashes blank
    const sc = 256 * 2 ** view.z
    const x0 = mercX(view.lng) - size.w / 2 / sc
    const y0 = mercY(view.lat) - size.h / 2 / sc
    const box = {
      x0: x0 - (size.w * 0.15) / sc,
      x1: x0 + (size.w * 1.15) / sc,
      y0: y0 - (size.h * 0.15) / sc,
      y1: y0 + (size.h * 1.15) / sc,
    }
    const want = tierFor(view.z)
    const wantKeys = tilesInView(want, box, exists)
    if (tier.current === null || wantKeys.every(isLoaded)) tier.current = want
    const useKeys = tier.current === want ? wantKeys : tilesInView(tier.current, box, exists)
    const missing = [...wantKeys, ...useKeys].filter((k) => !isLoaded(k))
    if (missing.length > 0) void Promise.all(missing.map(requestTile)).then(() => setTilesLoaded((n) => n + 1))

    const loadedKeys = useKeys.filter(isLoaded)
    const key = loadedKeys.join()
    if (merged.current?.key !== key) merged.current = { key, data: mergeTiles(loadedKeys) }
    drawMap(ctx, size.w, size.h, dpr, view, merged.current.data, patterns.current)
  }, [exists, view, size, tilesLoaded])

  const setView = (v: InkView) => setViewState((cur) => ({ ...cur, view: v }))
  const setClamped = (lat: number, lng: number, z: number) => {
    setView({
      lat: clamp(lat, limits.south, limits.north),
      lng: clamp(lng, limits.west, limits.east),
      z: clamp(z, minZ, MAP_MAX_ZOOM),
    })
  }

  const scale = 256 * 2 ** view.z
  const tlx = mercX(view.lng) * scale - size.w / 2
  const tly = mercY(view.lat) * scale - size.h / 2
  const project = useCallback<ProjectFn>(
    (lat, lng) => ({ x: mercX(lng) * scale - tlx, y: mercY(lat) * scale - tly }),
    [scale, tlx, tly],
  )

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    pinchBase.current = null
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 1) {
      const sc = 256 * 2 ** view.z
      const cx = mercX(view.lng) * sc - (e.clientX - prev.x)
      const cy = mercY(view.lat) * sc - (e.clientY - prev.y)
      setClamped(unprojectLat(cy / sc), (cx / sc) * 360 - 180, view.z)
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      if (pinchBase.current === null) pinchBase.current = dist
      const ratio = dist / pinchBase.current
      if (Math.abs(Math.log2(ratio)) > 0.02) {
        setClamped(view.lat, view.lng, view.z + Math.log2(ratio))
        pinchBase.current = dist
      }
    }
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    pointers.current.delete(e.pointerId)
    pinchBase.current = null
  }

  function onWheel(e: WheelEvent<HTMLDivElement>) {
    setClamped(view.lat, view.lng, view.z - e.deltaY * 0.0018)
  }

  const radius = reveal * Math.hypot(size.w, size.h) * 0.62
  const mask =
    reveal >= 1
      ? undefined
      : `radial-gradient(circle at 50% 50%, #000 ${radius}px, transparent ${radius + 110}px)`

  // nothing drawn here because this part of the city has not been downloaded
  const undrawn =
    exists !== null &&
    tilesInView(
      tierFor(view.z),
      {
        x0: mercX(view.lng) - size.w / 2 / scale,
        x1: mercX(view.lng) + size.w / 2 / scale,
        y0: mercY(view.lat) - size.h / 2 / scale,
        y1: mercY(view.lat) + size.h / 2 / scale,
      },
      exists,
    ).length === 0

  const buttons = [
    { label: '+', aria: 'Zoom in', act: () => setClamped(view.lat, view.lng, view.z + 0.6) },
    { label: '−', aria: 'Zoom out', act: () => setClamped(view.lat, view.lng, view.z - 0.6) },
    { label: '⌖', aria: 'Recentre map', act: () => setView(fitView(fitTo, size.w, size.h)) },
  ]

  return (
    <div
      ref={ref}
      className={`touch-none select-none overflow-hidden ${className ?? 'relative'}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onWheel={onWheel}
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        style={{ mixBlendMode: 'multiply', maskImage: mask, WebkitMaskImage: mask }}
      />
      <div className="pointer-events-none absolute inset-0">{decor}</div>
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {overlay({ project, zoom: view.z })}
      </div>

      <div className="absolute bottom-4 right-4 z-30 flex flex-col overflow-hidden rounded-sm border border-[#2a1a0b]/60 bg-[#e6d3a3]/80 text-[#2a1a0b]">
        {buttons.map((b, i) => (
          <button
            key={b.aria}
            aria-label={b.aria}
            onClick={b.act}
            className={`px-3 py-1.5 text-lg leading-none hover:bg-[#d4bd85] ${i > 0 ? 'border-t border-[#2a1a0b]/30' : ''}`}
          >
            {b.label}
          </button>
        ))}
      </div>

      {undrawn && (
        <div className="pointer-events-none absolute inset-x-0 top-16 z-20 flex justify-center px-6">
          <p className="rounded-sm border border-[#2a1a0b]/50 bg-[#e6d3a3]/90 px-3 py-1 text-center font-serif text-sm italic text-[#2a1a0b]">
            This part of Bengaluru has not been downloaded yet, so only the footsteps show. Run scripts/build-city-tiles.py.
          </p>
        </div>
      )}

      {!exists && (
        <div className="absolute inset-0 z-20 flex items-center justify-center font-serif text-xl italic text-[#2a1a0b]/80">
          {loadError ?? 'Drawing the corridors…'}
        </div>
      )}
    </div>
  )
}
