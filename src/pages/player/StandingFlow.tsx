import { CrownIcon } from '../../components/icons'
import { Button, Modal } from '../../components/ui'
import type { StandingResult } from '../../lib/types'

function ordinal(n: number) {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] ?? 'th'}`
}

/** A team's own place in the standings. Other teams are never shown. */
export function StandingModal({ result, onClose }: { result: StandingResult; onClose: () => void }) {
  return (
    <Modal top open onClose={onClose} title="Your standing" footer={<Button onClick={onClose}>Close</Button>}>
      <div className="space-y-3 text-center">
        <CrownIcon width={36} height={36} className="mx-auto text-gold-300" />
        <p className="font-display text-5xl text-gold-300">{ordinal(result.rank)}</p>
        <p className="font-serif text-xl text-parch-50">of {result.total} teams</p>
        <p className="text-sm text-parch-300">
          You hold <span className="text-gold-300">{result.points}</span> points. Teams tied on points share a place.
        </p>
      </div>
    </Modal>
  )
}
