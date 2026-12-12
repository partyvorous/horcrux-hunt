import type { ReactNode } from 'react'
import { PowerEmblem } from '../../components/PowerEmblem'
import { CrownIcon } from '../../components/icons'
import { Badge, Button, Modal, Notice, SectionTitle } from '../../components/ui'
import type { PlayerState } from '../../lib/types'
import { FreezesCard } from './FreezeParts'

interface Props {
  data: PlayerState
  busy: string | null
  error: string | null
  info: string | null
  onClose: () => void
  onUnseal: (locationId: string) => void
  onSkipQueue: () => void
  onFreeze: () => void
  onSnatch: () => void
  onStanding: () => void
  onTrackOnMap: () => void
  onFreezeDone: () => void
}

/**
 * Every power the team holds, in one place. It sits above the blocking screens (queue, freeze,
 * challenge), so powers stay usable whatever else the portal is doing.
 */
export function PowersPanel({
  data,
  busy,
  error,
  info,
  onClose,
  onUnseal,
  onSkipQueue,
  onFreeze,
  onSnatch,
  onStanding,
  onTrackOnMap,
  onFreezeDone,
}: Props) {
  const { powers, active, standing, locations, event } = data
  // a clue the control room holds back is never offered here
  const sealed = locations.filter((l) => l.access === 'locked' && l.allow_power_unlock && l.open_rule !== 'admin')
  const queued = active?.status === 'reached'

  const action = (p: PlayerState['powers'][number]): ReactNode => {
    switch (p.key) {
      case 'early_unlock':
        if (p.uses_left === 0) return null
        return sealed.length === 0 ? (
          <p className="text-xs text-parch-500">No sealed clue to open right now.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {sealed.map((l) => (
              <Button key={l.id} size="sm" variant="secondary" loading={busy === `early:${l.id}`} onClick={() => onUnseal(l.id)}>
                Unseal {l.label}
              </Button>
            ))}
          </div>
        )
      case 'free_hint':
        return <p className="text-xs text-parch-500">Used when you reveal Hint 1 or Hint 2 on a clue. You will be offered it there.</p>
      case 'snatch':
        return (
          <Button size="sm" disabled={p.uses_left === 0 && !data.snatch_pending} onClick={onSnatch}>
            {data.snatch_pending ? 'Resume' : 'Use Snatch'}
          </Button>
        )
      case 'freeze':
        return (
          <Button size="sm" disabled={p.uses_left === 0} onClick={onFreeze}>
            Use Freeze
          </Button>
        )
      case 'skip_queue': {
        const can = p.uses_left > 0 && queued && !active?.priority && (active?.queue_rank ?? 1) > 1
        return (
          <div className="space-y-1.5">
            <Button size="sm" disabled={!can} loading={busy === 'skipq'} onClick={onSkipQueue}>
              Skip the queue
            </Button>
            {!can && p.uses_left > 0 && (
              <p className="text-xs text-parch-500">
                {!queued
                  ? 'Available while your team is waiting in a challenge queue.'
                  : active?.priority
                    ? 'You have already skipped this queue.'
                    : 'You are already first in line.'}
              </p>
            )}
          </div>
        )
      }
      case 'wait_times':
        return (
          <p className="text-xs text-parch-500">
            Always active. The wait at each location shows on its clue, and updates by itself. Nothing to press.
          </p>
        )
      default:
        // death_eaters, head_start and the powers the control room made: honoured in person
        return <p className="text-xs italic text-gold-300/80">Honoured in person by the organisers.</p>
    }
  }

  return (
    <Modal top open onClose={onClose} title="Your powers" footer={<Button onClick={onClose}>Close</Button>}>
      <div className="space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        {info && <Notice tone="success">{info}</Notice>}

        <FreezesCard freezes={data.freezes ?? []} onDone={onFreezeDone} onMap={onTrackOnMap} />

        {powers.length === 0 && <p className="text-sm text-parch-500">Your team did not acquire any powers.</p>}
        <ul className="space-y-3">
          {powers.map((p) => (
            <li key={p.id} className="flex gap-3 rounded-lg border border-ink-600 bg-ink-900/60 p-3">
              <PowerEmblem kind={p.key} color={p.is_custom ? p.color : null} rem={3} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-sm uppercase tracking-[0.1em] text-gold-300">{p.name}</span>
                  {p.key === 'wait_times' ? (
                    <Badge tone={p.uses_left > 0 ? 'gold' : 'grey'}>{p.uses_left > 0 ? 'Always active' : 'Inactive'}</Badge>
                  ) : (
                    <Badge tone={p.uses_left > 0 ? 'gold' : 'grey'}>
                      {p.uses_left}/{p.uses_total} left
                    </Badge>
                  )}
                </div>
                <p className="text-xs leading-snug text-parch-300">{p.description}</p>
                {action(p)}
              </div>
            </li>
          ))}
        </ul>

        <div className="rule" />
        <SectionTitle>Standing</SectionTitle>
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm text-parch-300">
            <div className="flex items-center gap-2 text-parch-50">
              <CrownIcon width={16} height={16} className="text-gold-300" /> Reveal your standing
            </div>
            <div className="text-xs text-parch-500">
              {standing.available
                ? `${standing.max - standing.used} of ${standing.max} reveals left`
                : standing.used >= standing.max
                  ? 'All reveals used'
                  : `Only during Cluster ${event.settings.standing_cluster_position}`}
            </div>
          </div>
          <Button size="sm" variant="secondary" disabled={!standing.available} loading={busy === 'standing'} onClick={onStanding}>
            Reveal
          </Button>
        </div>
      </div>
    </Modal>
  )
}
