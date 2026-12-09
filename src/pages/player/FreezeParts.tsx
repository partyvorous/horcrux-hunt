import { SnowIcon } from '../../components/icons'
import { Badge, Button, Card, Modal, SectionTitle } from '../../components/ui'
import type { PlayerState } from '../../lib/types'
import { useCountdown } from '../../lib/useCountdown'

/** The blocking portal a frozen team sees. Timed freezes show a countdown. */
export function FrozenPortal({ open, until, onDone }: { open: boolean; until: string | null; onDone: () => void }) {
  const { label, secondsLeft } = useCountdown(until, onDone)
  return (
    <Modal open={open} blocking reserveBottom title="Your team is frozen">
      <div className="space-y-3 text-center">
        <SnowIcon width={44} height={44} className="mx-auto text-slate-blue" />
        {until ? (
          <>
            <p className="font-serif text-xl text-parch-50">A rival has frozen your team.</p>
            <div className="font-display text-5xl text-gold-300" aria-live="off">
              {label}
            </div>
            <p className="text-sm text-parch-300">
              {secondsLeft === 0 ? 'The freeze is lifting…' : 'You cannot move or act until the timer ends.'}
            </p>
          </>
        ) : (
          <p className="font-serif text-xl text-parch-50">Your team cannot move till the freeze is disabled.</p>
        )}
        <p className="text-sm text-parch-300">Stay exactly where you are. Moving while frozen costs points.</p>
      </div>
    </Modal>
  )
}

function FreezeRow({ f, onDone, onMap }: { f: PlayerState['freezes'][number]; onDone: () => void; onMap: () => void }) {
  const { label } = useCountdown(f.status === 'active' ? f.ends_at : null, onDone)
  return (
    <li className="flex items-center justify-between gap-3 rounded-md border border-slate-blue/40 bg-slate-blue/10 px-3 py-2.5">
      <div className="min-w-0">
        <div className="truncate text-sm text-parch-50">{f.target}</div>
        <div className="text-xs text-parch-500">
          {f.status === 'active' ? `Frozen · ${label} left` : 'In a challenge. Freezes the moment they finish'}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {f.status === 'pending' && <Badge tone="amber">Pending</Badge>}
        <Button size="sm" variant="secondary" onClick={onMap}>
          Track
        </Button>
      </div>
    </li>
  )
}

/** Teams this team has frozen, with countdowns and a shortcut to the Marauder's Map. */
export function FreezesCard({
  freezes,
  onDone,
  onMap,
}: {
  freezes: PlayerState['freezes']
  onDone: () => void
  onMap: () => void
}) {
  if (freezes.length === 0) return null
  return (
    <Card className="space-y-3 p-4">
      <SectionTitle>Your freezes</SectionTitle>
      <ul className="space-y-2">
        {freezes.map((f) => (
          <FreezeRow key={f.id} f={f} onDone={onDone} onMap={onMap} />
        ))}
      </ul>
    </Card>
  )
}
