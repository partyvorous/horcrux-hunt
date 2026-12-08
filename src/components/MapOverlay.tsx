import { useEffect } from 'react'
import type { MapSnapshot } from '../lib/types'
import { MarauderMap } from './MarauderMap'

/** Full-screen Marauder's Map for players and volunteers. */
export function MapOverlay({ fetchSnapshot, onClose }: { fetchSnapshot: () => Promise<MapSnapshot>; onClose: () => void }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])
  return (
    <div className="fixed inset-0 z-[55] bg-[#1a1308]" role="dialog" aria-modal="true" aria-label="The Marauder's Map">
      <MarauderMap fetchSnapshot={fetchSnapshot} onClose={onClose} />
    </div>
  )
}
