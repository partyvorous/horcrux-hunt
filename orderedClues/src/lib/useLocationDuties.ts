import { useEffect, useRef } from 'react'
import { getPosition, locationPermission } from './geo'
import { rpc } from './supabase'
import type { PlayerState } from './types'

/**
 * Background duties a player's open app performs for its team:
 *  - answers a pending arrival check with this device's position (teammates help each other)
 *  - while the team is frozen, reports position so movement can be penalised
 * Both run only while the page is open and location permission is already granted.
 */
export function useLocationDuties(token: string, state: PlayerState | undefined) {
  const answered = useRef<string | null>(null)
  const checkId = state?.reach?.status === 'pending' ? state.reach.check_id : null
  // while tracking is switched off in the control room, no movement is reported
  const trackingOn = state?.tracking?.enabled ?? true
  const frozen = (state?.team.frozen ?? false) && trackingOn

  useEffect(() => {
    if (!checkId || answered.current === checkId) return
    answered.current = checkId
    void (async () => {
      if ((await locationPermission()) !== 'granted') return
      try {
        const fix = await getPosition(8000)
        await rpc('player_report_position', {
          p_token: token,
          p_check: checkId,
          p_lat: fix.lat,
          p_lng: fix.lng,
          p_accuracy: fix.accuracy,
        })
      } catch {
        // best effort: the tapping device or another teammate may still qualify
      }
    })()
  }, [checkId, token])

  useEffect(() => {
    if (!frozen) return
    let stopped = false
    const tick = async () => {
      if (stopped || (await locationPermission()) === 'denied') return
      try {
        const fix = await getPosition(10000)
        if (stopped) return
        await rpc('player_report_freeze_position', {
          p_token: token,
          p_lat: fix.lat,
          p_lng: fix.lng,
          p_accuracy: fix.accuracy,
        })
      } catch {
        // ignore: try again on the next tick
      }
    }
    void tick()
    const id = setInterval(() => void tick(), 12000)
    return () => {
      stopped = true
      clearInterval(id)
    }
  }, [frozen, token])
}
