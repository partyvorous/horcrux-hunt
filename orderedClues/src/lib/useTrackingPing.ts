import { useEffect, useRef } from 'react'
import { getPosition, locationPermission } from './geo'
import { rpc } from './supabase'
import type { TrackingInfo } from './types'

const PING_EVERY_MS = 60_000

/**
 * While the control room has tracking on, an open player app tells the server it is alive once a
 * minute, with its position when location is allowed. That is what lets the system notice a member
 * who has gone quiet and check that a team is together. When a togetherness check starts
 * (request_id changes) every phone answers straight away with a fresh fix. Nothing is sent when
 * tracking is off.
 */
export function useTrackingPing(token: string, tracking: TrackingInfo | undefined) {
  const enabled = tracking?.enabled === true
  const requestId = tracking?.request_id ?? null
  const answered = useRef<string | null>(requestId)
  const busy = useRef(false)

  useEffect(() => {
    if (!enabled) return
    const ping = async () => {
      if (busy.current) return
      busy.current = true
      try {
        let fix: Awaited<ReturnType<typeof getPosition>> | null = null
        if ((await locationPermission()) === 'granted') {
          fix = await getPosition(8000).catch(() => null)
        }
        await rpc('player_ping', {
          p_token: token,
          p_lat: fix?.lat ?? null,
          p_lng: fix?.lng ?? null,
          p_accuracy: fix?.accuracy ?? null,
        })
      } catch {
        // no network or no fix this round: the next ping tries again
      } finally {
        busy.current = false
      }
    }
    void ping()
    const id = setInterval(() => void ping(), PING_EVERY_MS)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void ping()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled, token])

  // a togetherness check was started: answer now, with a fresh position
  useEffect(() => {
    if (!enabled || !requestId || answered.current === requestId) return
    answered.current = requestId
    void (async () => {
      try {
        let fix: Awaited<ReturnType<typeof getPosition>> | null = null
        if ((await locationPermission()) === 'granted') {
          fix = await getPosition(8000).catch(() => null)
        }
        await rpc('player_ping', {
          p_token: token,
          p_lat: fix?.lat ?? null,
          p_lng: fix?.lng ?? null,
          p_accuracy: fix?.accuracy ?? null,
        })
      } catch {
        // best effort
      }
    })()
  }, [enabled, requestId, token])
}
