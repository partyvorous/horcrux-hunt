import { useState } from 'react'
import { InkMap } from '../../components/InkMap'
import { Badge, Button, Card, Input, SectionTitle } from '../../components/ui'
import { q } from '../../lib/adminData'
import { AREA_PRESETS, CITY_BOUNDS, parseArea } from '../../lib/mapConfig'
import type { MapArea } from '../../lib/mapConfig'
import { supabase } from '../../lib/supabase'
import type { EventRow } from '../../lib/types'
import { useAction } from '../../lib/useAction'
import { ErrorLine } from './shared'

const round = (n: number) => Math.round(n * 1e5) / 1e5

/** Width and height of an area in kilometres, for a plain-words summary. */
function sizeKm(a: MapArea) {
  const h = (a.north - a.south) * 111.32
  const w = (a.east - a.west) * 111.32 * Math.cos((((a.north + a.south) / 2) * Math.PI) / 180)
  return `${w.toFixed(1)} × ${h.toFixed(1)} km`
}

/** Clips a rectangle to the downloaded city and rounds it for storage. */
function toCity(a: MapArea): MapArea {
  return {
    south: round(Math.max(a.south, CITY_BOUNDS.south)),
    west: round(Math.max(a.west, CITY_BOUNDS.west)),
    north: round(Math.min(a.north, CITY_BOUNDS.north)),
    east: round(Math.min(a.east, CITY_BOUNDS.east)),
  }
}

interface Place {
  name: string
  area: MapArea
}

/** A place that is only a point or a building still gets a usable window: at least about 700 m across. */
function withMinSize(a: MapArea): MapArea {
  const pad = 0.0032
  const midLat = (a.south + a.north) / 2
  const midLng = (a.west + a.east) / 2
  return {
    south: Math.min(a.south, midLat - pad),
    north: Math.max(a.north, midLat + pad),
    west: Math.min(a.west, midLng - pad),
    east: Math.max(a.east, midLng + pad),
  }
}

/** Looks a place up with OpenStreetMap's Nominatim, restricted to Bengaluru. */
async function searchPlaces(text: string): Promise<Place[]> {
  const { south, west, north, east } = CITY_BOUNDS
  const url =
    'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&bounded=1&countrycodes=in&accept-language=en' +
    `&viewbox=${west},${north},${east},${south}&q=${encodeURIComponent(text)}`
  const res = await fetch(url)
  if (!res.ok) throw new Error('The place search is not answering. Pan and zoom the map instead, or try again shortly.')
  const rows = (await res.json()) as { display_name: string; boundingbox: string[] }[]
  return rows.map((r) => {
    const [s, n, w, e] = r.boundingbox.map(Number)
    return { name: r.display_name.split(', ').slice(0, 3).join(', '), area: withMinSize({ south: s, north: n, west: w, east: e }) }
  })
}

/**
 * The control room picks the part of Bengaluru the Marauder's Map opens on and stays within.
 * Pan and zoom until the map shows the ground you want, then take that view as the hunt area.
 */
export function AreaPicker({ event, onSaved }: { event: EventRow; onSaved: () => Promise<void> }) {
  const saved = parseArea(event.settings.map_area)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<MapArea | null>(null)
  const { busy, error, run } = useAction()
  const [text, setText] = useState('')
  const [places, setPlaces] = useState<Place[] | null>(null)
  /** where the map is sent by a search; the saved area stays outlined meanwhile */
  const [focus, setFocus] = useState<MapArea | null>(null)

  async function search() {
    if (!text.trim()) return
    const found = await run('search', () => searchPlaces(text.trim()))
    if (found) {
      setPlaces(found)
      if (found.length > 0) setFocus(found[0].area)
    }
  }

  async function save(area: MapArea | null) {
    const ok = await run('area', async () => {
      await q(supabase.from('events').update({ settings: { ...event.settings, map_area: area } }).eq('id', event.id))
      return true
    })
    if (ok) {
      await onSaved()
      setFocus(null)
      if (area === null) setOpen(false)
    }
  }

  const candidate = view ? toCity(view) : null

  return (
    <Card className="space-y-4 p-5">
      <SectionTitle
        aside={
          <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)}>
            {open ? 'Close' : 'Choose area'}
          </Button>
        }
      >
        Hunt area
      </SectionTitle>
      <div className="flex flex-wrap items-center gap-2 text-sm text-parch-300">
        {saved ? (
          <>
            <Badge tone="gold">Custom area</Badge> {sizeKm(saved)}. Everyone's map opens here and cannot wander far from it.
          </>
        ) : (
          <>
            <Badge tone="grey">Whole city</Badge> No area chosen, so the map shows all of Bengaluru.
          </>
        )}
      </div>

      {open && (
        <div className="space-y-3">
          <p className="text-xs text-parch-500">
            Search for a place, or pan and zoom the map until it shows the ground the hunt covers, then press <strong>Use this view</strong>. The dashed
            line is the area now saved.
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs uppercase tracking-wider text-parch-500">Ready-made</span>
            {AREA_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => setFocus(p.area)}
                className="rounded-md border border-gold-400/30 bg-gold-400/5 px-2.5 py-1 text-gold-200 hover:border-gold-400/60 hover:text-gold-100"
              >
                {p.name}
              </button>
            ))}
          </div>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              void search()
            }}
          >
            <Input
              className="min-w-0 flex-1"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Search a place in Bengaluru, e.g. Mahadevpura or Cubbon Park"
            />
            <Button type="submit" variant="secondary" loading={busy === 'search'} disabled={!text.trim()}>
              Search
            </Button>
          </form>
          {places && (
            <div className="flex flex-wrap gap-2 text-sm">
              {places.length === 0 && <span className="text-parch-500">Nothing found inside Bengaluru. Try another spelling.</span>}
              {places.map((p) => (
                <button
                  key={p.name + p.area.south}
                  onClick={() => setFocus(p.area)}
                  className="rounded-md border border-ink-600 bg-ink-900/60 px-2.5 py-1 text-parch-300 hover:border-gold-400/50 hover:text-parch-50"
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
          <div className="parchment relative h-[58vh] overflow-hidden rounded-lg">
            <div className="parchment-stains pointer-events-none absolute inset-0" />
            <div className="parchment-grain pointer-events-none absolute inset-0" />
            <InkMap
              className="absolute inset-0"
              free
              area={focus ?? saved}
              onView={setView}
              decor={<div className="parchment-burn absolute inset-0" />}
              overlay={({ project }) => {
                if (!saved) return null
                const a = project(saved.north, saved.west)
                const b = project(saved.south, saved.east)
                return (
                  <div
                    className="absolute border-2 border-dashed border-[#7a1f1f]"
                    style={{ left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y, background: 'rgba(122,31,31,0.06)' }}
                  />
                )
              }}
            />
          </div>
          <ErrorLine message={error} />
          <div className="flex flex-wrap items-center gap-2">
            <Button loading={busy === 'area'} disabled={!candidate} onClick={() => candidate && void save(candidate)}>
              Use this view{candidate ? ` (${sizeKm(candidate)})` : ''}
            </Button>
            <Button variant="ghost" disabled={!saved || busy === 'area'} onClick={() => void save(null)}>
              Show the whole city
            </Button>
          </div>
        </div>
      )}
    </Card>
  )
}
