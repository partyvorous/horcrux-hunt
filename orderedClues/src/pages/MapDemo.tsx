import { useEffect, useState } from 'react'
import { MarauderMap } from '../components/MarauderMap'
import { AREA_PRESETS } from '../lib/mapConfig'
import type { MapSnapshot, MapTeam } from '../lib/types'

/** Dev-only preview of the Marauder's Map with made-up teams moving around (route: /map-demo). */
const STEPS = 7

// [start, end] per team, walked in STEPS refreshes, like live 10 s updates would be
const WALKS: { name: string; me?: boolean; from: [number, number]; to: [number, number]; staleS?: number }[] = [
  { name: 'Gryffin Doors', me: true, from: [12.9895, 77.6905], to: [12.9922, 77.6962] },
  { name: 'Night Owls', from: [12.9950, 77.7040], to: [12.9936, 77.6998] },
  { name: 'Marauders', from: [12.9870, 77.6870], to: [12.9905, 77.6935] },
  { name: 'Dragon Post', from: [12.9890, 77.7015], to: [12.9890, 77.7015], staleS: 260 },
  { name: 'Wand Wardens', from: [12.9985, 77.6930], to: [12.9958, 77.6950] },
]

function frame(step: number): MapSnapshot {
  const now = Date.now()
  const t = step / (STEPS - 1)
  const teams: MapTeam[] = WALKS.map((w, i) => ({
    key: `t${i}`,
    team_id: `t${i}`,
    name: w.name,
    is_me: Boolean(w.me),
    lat: w.from[0] + (w.to[0] - w.from[0]) * t,
    lng: w.from[1] + (w.to[1] - w.from[1]) * t,
    accuracy: 15,
    updated_at: new Date(now - (w.staleS ?? 4) * 1000).toISOString(),
  }))
  // ?area=city shows the whole of Bengaluru, as when no hunt area is chosen
  const wholeCity = window.location.search.includes('area=city')
  const preset = AREA_PRESETS.find((p) => window.location.search.includes(`area=${p.id}`))
  return {
    server_time: new Date(now).toISOString(),
    teams,
    area: wholeCity ? null : (preset?.area ?? AREA_PRESETS[0].area),
  }
}

export default function MapDemo() {
  const [step, setStep] = useState(0)
  useEffect(() => {
    if (step >= STEPS - 1) return
    const id = setTimeout(() => setStep((s) => s + 1), 400)
    return () => clearTimeout(id)
  }, [step])

  return (
    <div className="h-screen">
      <MarauderMap fetchSnapshot={async () => frame(step)} snapshot={frame(step)} onClose={() => undefined} fullscreen intro={!window.location.search.includes('skip')} />
    </div>
  )
}
