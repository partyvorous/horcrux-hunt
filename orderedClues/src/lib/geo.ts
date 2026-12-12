export interface Fix {
  lat: number
  lng: number
  accuracy: number
}

export class GeoError extends Error {}

/** One high-accuracy GPS reading. Needs HTTPS (or localhost) and the user's permission. */
export function getPosition(timeoutMs = 12000): Promise<Fix> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new GeoError('This device cannot share its location.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      (err) => {
        reject(
          new GeoError(
            err.code === err.PERMISSION_DENIED
              ? 'Location permission is blocked. Allow location for this site in your browser settings.'
              : err.code === err.TIMEOUT
                ? 'Could not get a GPS fix in time. Move to open sky and try again.'
                : 'Your location is unavailable right now.',
          ),
        )
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 5000 },
    )
  })
}

export async function locationPermission(): Promise<PermissionState | 'unknown'> {
  try {
    const status = await navigator.permissions.query({ name: 'geolocation' })
    return status.state
  } catch {
    return 'unknown'
  }
}

/**
 * Pulls coordinates out of whatever an admin pastes: "19.0760, 72.8777", a long Google Maps URL
 * (@lat,lng or !3d..!4d.. or q=lat,lng). Short maps.app.goo.gl links hide them, so they return null.
 */
export function parseCoords(input: string): { lat: number; lng: number } | null {
  const text = decodeURIComponent(input.trim())
  const patterns = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
    /[?&](?:q|ll|query|destination)=(-?\d+(?:\.\d+)?)[, ]+(-?\d+(?:\.\d+)?)/,
    /^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/,
  ]
  for (const re of patterns) {
    const m = re.exec(text)
    if (m) {
      const lat = Number(m[1])
      const lng = Number(m[2])
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng }
    }
  }
  return null
}
