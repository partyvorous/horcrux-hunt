import { AuctionResults, AuctionStage, StageFrame, VeiledStage } from '../components/AuctionStage'
import type { StageOutcome } from '../components/AuctionStage'
import type { PowerRow } from '../lib/types'
import { useStageScale } from '../lib/useStageScale'

/** Dev-only preview of the auction stage: /auction-demo?view=veiled|power|custom|sold|unsold|results (add &still). */
const mk = (key: string, name: string, description: string, price: number, color: string | null = null): PowerRow => ({
  id: key, event_id: 'demo', key, name, description, default_price: price, default_uses: 1,
  color, is_custom: color !== null, in_auction: true,
})
const FREEZE = mk('freeze', 'Freeze a Team', "Freeze a rival team for 10 minutes. Track them on the Marauder's Map while it lasts.", 120)
const CUSTOM = mk('custom_a1b2c3d4', 'Cloak of Whispers', 'Hear one secret hint from the organisers. Honoured in person.', 90, '#ff6fb5')
const POWERS = [
  mk('early_unlock', 'Early Unlock', 'Open a sealed clue early.', 80),
  mk('snatch', 'Snatch Points', 'Take points from a rival team.', 150),
  FREEZE,
  mk('head_start', 'Early Head Start', 'Begin a cluster ten minutes before everyone else.', 100),
]

export default function AuctionDemo() {
  useStageScale()
  const q = window.location.search
  document.documentElement.classList.toggle('still', q.includes('still'))
  const outcome: StageOutcome = q.includes('view=sold')
    ? { kind: 'sold', id: 'x', team: 'Dragon Post', price: 135 }
    : q.includes('view=unsold')
      ? { kind: 'unsold' }
      : null
  return (
    <div className="mx-auto max-w-6xl p-6">
      <StageFrame>
        {q.includes('view=veiled') ? (
          <VeiledStage note="The powers are unveiled one at a time. For each, say which team bought it and for how many points." />
        ) : q.includes('view=results') ? (
          <AuctionResults
            rows={[
              { power: POWERS[0], buyers: [{ team: 'Night Owls', price: 80 }] },
              { power: POWERS[1], buyers: [] },
              { power: POWERS[2], buyers: [{ team: 'Dragon Post', price: 135 }] },
              { power: POWERS[3], buyers: [{ team: 'Wand Wardens', price: 100 }] },
              { power: CUSTOM, buyers: [{ team: 'Night Owls', price: 90 }] },
            ]}
          />
        ) : (
          <AuctionStage power={q.includes('custom') ? CUSTOM : FREEZE} outcome={outcome} />
        )}
      </StageFrame>
    </div>
  )
}
