import { useEffect, useState } from 'react'
import { SnapeCurtain } from '../components/SnapeCurtain'
import type { TrackingInfo } from '../lib/types'
import { TrackingNotices } from './player/TrackingParts'

/** Dev-only preview of the curtained figure and the tracking prompts: /tracking-demo?view=peek|problem|apart (add &still). */
export default function TrackingDemo() {
  const q = window.location.search
  document.documentElement.classList.toggle('still', q.includes('still'))
  const apart = q.includes('view=apart')
  const full: TrackingInfo = {
    enabled: true,
    checking: q.includes('view=peek'),
    state: apart ? 'apart' : 'together',
    checked_at: apart ? '2026-12-09T10:00:00Z' : null,
    detail: apart
      ? { groups: [['Harry', 'Hermione'], ['Ron']], silent: ['Neville'], excused: [], radius_m: 100 }
      : null,
    nudge: q.includes('view=problem') ? { id: 'demo-nudge', at: new Date().toISOString() } : null,
    problems: q.includes('view=problem')
      ? [{ id: 'm1', name: 'Neville', silent_s: 260 }]
      : [],
    excused: [],
  }
  // a result is only announced when it arrives while the screen is open, so it lands a moment after load
  const [tracking, setTracking] = useState<TrackingInfo>({ ...full, checked_at: null })
  useEffect(() => {
    const id = setTimeout(() => setTracking(full), 300)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <div className="mx-auto max-w-xl space-y-5 p-6">
      <div className="flex items-center justify-between border-b border-gold-400/15 pb-3">
        <span className="font-display text-sm uppercase tracking-[0.14em] text-parch-50">Gryffin Doors</span>
        <div className="flex items-center gap-3">
          <SnapeCurtain peeking={Boolean(tracking.checking)} />
          <SnapeCurtain peeking />
          <div className="font-display text-2xl text-gold-300">420</div>
        </div>
      </div>
      <TrackingNotices token="demo" memberId="demo" tracking={tracking} onChanged={async () => undefined} />
    </div>
  )
}
