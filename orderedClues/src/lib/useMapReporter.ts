import { useEffect } from 'react'
import { getPosition, locationPermission } from './geo'
import { onBroadcast } from './realtime'
import { rpc } from './supabase'

const REPORT_EVERY_MS = 10_000
const WATCH_WINDOW_MS = 25_000

/**
 * A player's open app helps power the Marauder's Map, but only while somebody is looking:
 * every map refresh broadcasts "watch", which keeps this loop alive for another 25 s. With nobody
 * watching, nothing is read or sent.
 */
export function useMapReporter(token: string, enabled: boolean) {
  useEffect(() => {
    if (!enabled) return
    let until = 0
    let timer: ReturnType<typeof setInterval> | undefined
    let busy = false

    const stop = () => {
      clearInterval(timer)
      timer = undefined
    }

    const report = async () => {
      if (Date.now() > until) {
        stop()
        return
      }
      if (busy || document.visibilityState !== 'visible') return
      busy = true
      try {
        if ((await locationPermission()) === 'denied') return
        const fix = await getPosition(8000)
        await rpc('player_report_map_position', {
          p_token: token,
          p_lat: fix.lat,
          p_lng: fix.lng,
          p_accuracy: fix.accuracy,
        })
      } catch {
        // no fix this round; try again on the next tick
      } finally {
        busy = false
      }
    }

    const off = onBroadcast('map', (event) => {
      if (event !== 'watch') return
      until = Date.now() + WATCH_WINDOW_MS
      if (!timer) {
        void report()
        timer = setInterval(() => void report(), REPORT_EVERY_MS)
      }
    })

    return () => {
      off()
      stop()
    }
  }, [token, enabled])
}
