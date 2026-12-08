/** A rectangle on the map, in degrees. */
export interface MapArea {
  south: number
  west: number
  north: number
  east: number
}

/**
 * The whole of Bengaluru, the extent of the downloaded tiles (scripts/build-city-tiles.py uses the
 * same box). With no hunt area chosen in the control room the map shows all of this.
 */
export const CITY_BOUNDS: MapArea = { south: 12.8, west: 77.44, north: 13.18, east: 77.8 }

/**
 * Ready-made hunt areas for the control room's picker. Their tiles are downloaded with
 * `scripts/build-city-tiles.py` (see the README for the exact command).
 */
export const AREA_PRESETS: { id: string; name: string; area: MapArea }[] = [
  { id: 'mahadevpura', name: 'Mahadevpura', area: { south: 12.975, west: 77.675, north: 13.008, east: 77.718 } },
  { id: 'mg-road', name: 'MG Road & Ashok Nagar', area: { south: 12.96, west: 77.59, north: 12.988, east: 77.626 } },
  { id: 'church-street', name: 'Church Street', area: { south: 12.969, west: 77.6, north: 12.981, east: 77.614 } },
  { id: 'sobha-dream-acres', name: 'Sobha Dream Acres', area: { south: 12.925, west: 77.715, north: 12.952, east: 77.752 } },
]

export const MAP_MAX_ZOOM = 18.5

/** Accepts only a sane rectangle, so a bad value in the settings falls back to the whole city. */
export function parseArea(v: unknown): MapArea | null {
  if (!v || typeof v !== 'object') return null
  const a = v as Record<string, unknown>
  const { south, west, north, east } = a
  if (![south, west, north, east].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
  const area = { south, west, north, east } as MapArea
  if (area.south >= area.north || area.west >= area.east) return null
  if (area.south < -85 || area.north > 85 || area.west < -180 || area.east > 180) return null
  return area
}
