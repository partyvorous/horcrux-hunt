import { useEffect } from 'react'
import { lockScroll } from '../lib/scrollLock'
import type { MapSnapshot } from '../lib/types'
import { MarauderMap } from './MarauderMap'

/** Full-screen Marauder's Map for players and volunteers. */
export function MapOverlay({ fetchSnapshot, onClose }: { fetchSnapshot: () => Promise<MapSnapshot>; onClose: () => void }) {
  useEffect(() => lockScroll(), [])
  return (
    <div className="fixed inset-0 z-[55] bg-[#1a1308]" role="dialog" aria-modal="true" aria-label="The Marauder's Map">
      <MarauderMap fetchSnapshot={fetchSnapshot} onClose={onClose} />
    </div>
  )
}
