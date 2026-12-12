import { RichText } from '../../components/RichText'
import { Badge, Button, Card, ParchmentPanel, cx } from '../../components/ui'
import { CheckIcon, ChevronIcon, ExternalIcon, ImageIcon, LockIcon, PinIcon, SkullIcon, TextIcon, UnlockIcon } from '../../components/icons'
import { formatSigned } from '../../lib/points'
import type { EventSettings, PlayerHint, PlayerLocation, PlayerPower } from '../../lib/types'
import { WaitChip } from './WaitChip'

interface Props {
  loc: PlayerLocation
  powers: PlayerPower[]
  settings: EventSettings
  /** team is mid-quest or frozen: no new location can be started */
  startDisabled: boolean
  busy: string | null
  open: boolean
  onToggle: () => void
  onGo: (loc: PlayerLocation) => void
  onHint: (loc: PlayerLocation, hint: PlayerHint) => void
  onEarlyUnlock: (loc: PlayerLocation) => void
  onSkipUnlock: (loc: PlayerLocation) => void
}

/** One small mark for the collapsed row, the most important thing about this clue. */
function StatusMark({ loc }: { loc: PlayerLocation }) {
  if (loc.status === 'completed') {
    return (
      <Badge tone="green">
        <CheckIcon width={12} height={12} /> Done{loc.points_awarded ? ` ${formatSigned(loc.points_awarded)}` : ''}
      </Badge>
    )
  }
  if (loc.status === 'skipped') {
    return (
      <Badge tone="red">
        <SkullIcon width={12} height={12} /> Skipped
      </Badge>
    )
  }
  if (loc.access === 'active') return <Badge tone="gold">In progress</Badge>
  if (loc.access === 'locked') {
    return (
      <Badge tone="grey">
        <LockIcon width={12} height={12} /> Sealed
      </Badge>
    )
  }
  if (loc.status === 'unlocked') {
    return (
      <Badge tone="blue">
        <UnlockIcon width={12} height={12} /> Unsealed
      </Badge>
    )
  }
  if (loc.overloaded) return <Badge tone="amber">Busy</Badge>
  return null
}

/** A lean row, "Clue 3" and a small status mark. Tapping it opens the clue, hints and controls. */
export function ClueCard({ loc, powers, settings, startDisabled, busy, open, onToggle, onGo, onHint, onEarlyUnlock, onSkipUnlock }: Props) {
  const earlyUnlock = powers.find((p) => p.key === 'early_unlock')
  // a clue the control room holds back can be opened by nothing else: no power, no skipping
  const held = loc.open_rule === 'admin'
  const canEarly = !held && loc.allow_power_unlock && (earlyUnlock?.uses_left ?? 0) > 0
  const canSkip = !held && loc.allow_skip_unlock && loc.skip_count > 0
  const done = loc.access === 'done'
  const locked = loc.access === 'locked'
  // a challenge the team skipped itself: nothing of it is ever sent again
  const sealedSkip = loc.status === 'skipped' && loc.skip_kind === 'challenge'

  return (
    <Card
      className={cx(done && !open && 'opacity-75', open && 'border-gold-400/45')}
      style={open ? undefined : { backgroundImage: 'none' }}
    >
      <button
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left"
      >
        <span className="min-w-0 space-y-1">
          <h3 className="font-display text-base uppercase tracking-[0.16em] text-gold-300">{loc.label}</h3>
          {loc.wait && !open && (
            <span className="block">
              <WaitChip wait={loc.wait} compact />
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-2.5">
          <StatusMark loc={loc} />
          <ChevronIcon width={18} height={18} className={cx('text-parch-500 transition-transform', open && 'rotate-180')} />
        </span>
      </button>

      {open && (
        <div className="space-y-4 border-t border-gold-400/15 px-5 pb-5 pt-4">
          {loc.overloaded && loc.access !== 'done' && <Badge tone="amber">Heavy traffic at this location</Badge>}
          {loc.wait && <WaitChip wait={loc.wait} />}
      {sealedSkip ? (
        <div className="space-y-2 rounded-lg border border-crimson-500/40 bg-crimson-500/10 px-4 py-4 text-center">
          <div className="flex justify-center text-crimson-400">
            <SkullIcon width={26} height={26} />
          </div>
          <div className="font-display text-sm uppercase tracking-[0.2em] text-crimson-400">Skipped and sealed</div>
          <p className="font-serif text-lg italic leading-snug text-parch-300">
            Your team chose to skip this challenge. Its clue and mission stay sealed and can never be attempted again.
          </p>
        </div>
      ) : locked ? (
        <div className="space-y-3">
          <p className="font-serif text-lg italic text-parch-300">
            {held
              ? 'This clue will be opened by the control room.'
              : loc.open_rule === 'clue'
                ? `This clue is sealed. It opens when ${loc.open_after_label ?? 'an earlier clue'} is finished.`
                : 'This clue is sealed. It opens once every earlier clue in this cluster is finished.'}
          </p>
          {held && <p className="text-xs text-parch-500">Wait for the organisers' word. Powers and skipping cannot open it.</p>}
          {(canEarly || canSkip) && (
            <div className="flex flex-col gap-2 sm:flex-row">
              {canEarly && (
                <Button
                  variant="secondary"
                  loading={busy === `early:${loc.id}`}
                  onClick={() => onEarlyUnlock(loc)}
                >
                  <UnlockIcon width={16} height={16} /> Use Early Unlock ({earlyUnlock?.uses_left} left)
                </Button>
              )}
              {canSkip && (
                <Button
                  variant="ghost"
                  disabled={startDisabled}
                  loading={busy === `skip:${loc.id}`}
                  onClick={() => onSkipUnlock(loc)}
                >
                  {loc.open_rule === 'clue'
                    ? `Skip ${loc.open_after_label ?? 'the earlier clue'}`
                    : `Skip ${loc.skip_count} earlier ${loc.skip_count === 1 ? 'clue' : 'clues'}`}{' '}
                  · −{loc.skip_count * settings.skip_penalty} pts
                </Button>
              )}
            </div>
          )}
          {canSkip && startDisabled && (
            <p className="text-xs text-parch-500">Skipping is unavailable while your team is on a trip or frozen.</p>
          )}
        </div>
      ) : (
        <ParchmentPanel className="px-5 py-5">
          <RichText html={loc.clue} className="ink-text text-[1.3rem] leading-snug" />
        </ParchmentPanel>
      )}

      {!locked && !sealedSkip && loc.hints.length > 0 && (
        <div className="space-y-2">
          <div className="rule" />
          <div className="text-[10px] uppercase tracking-[0.22em] text-parch-500">Hints</div>
          <div className="space-y-2">
            {loc.hints.map((h, i) => (
              <HintRow
                key={h.id}
                hint={h}
                disabled={done}
                // hints open in order: Hint 2 only once Hint 1 is revealed, and so on
                waitFor={i > 0 && !loc.hints[i - 1].revealed ? loc.hints[i - 1].number : null}
                onReveal={() => onHint(loc, h)}
              />
            ))}
          </div>
        </div>
      )}

      {loc.access === 'open' && (
        <Button
          size="lg"
          className="w-full"
          disabled={startDisabled}
          loading={busy === `go:${loc.id}`}
          onClick={() => onGo(loc)}
        >
          <PinIcon width={18} height={18} /> Going to this location now
        </Button>
      )}
        </div>
      )}
    </Card>
  )
}

const AUDIO = /\.(mp3|m4a|wav|ogg)(\?|#|$)/i
const VIDEO = /\.(mp4|webm|mov)(\?|#|$)/i

/** Media hints are usually an image, but video and audio links play in place too. */
function Media({ url, label }: { url: string; label: string }) {
  if (VIDEO.test(url)) {
    return <video src={url} controls playsInline className="max-h-64 w-full rounded-md border border-ink-600" />
  }
  if (AUDIO.test(url)) {
    return <audio src={url} controls className="w-full" />
  }
  return (
    <a href={url} target="_blank" rel="noreferrer" className="block">
      <img src={url} alt={label} className="max-h-64 w-full rounded-md border border-ink-600 object-contain" loading="lazy" />
    </a>
  )
}

function HintRow({
  hint,
  disabled,
  waitFor,
  onReveal,
}: {
  hint: PlayerHint
  disabled: boolean
  /** the earlier hint that must be revealed first, when this one is still out of reach */
  waitFor: number | null
  onReveal: () => void
}) {
  const Icon = hint.kind === 'text' ? TextIcon : hint.kind === 'location' ? PinIcon : ImageIcon
  if (!hint.revealed) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-ink-600 bg-ink-900/60 px-3 py-2">
        <span className="flex items-center gap-2 text-sm text-parch-300">
          <Icon width={16} height={16} /> Hint {hint.number}
          {hint.kind !== 'text' && (
            <span className="text-xs text-parch-500">{hint.kind === 'location' ? 'location' : 'media'}</span>
          )}
        </span>
        {waitFor !== null ? (
          <span className="flex items-center gap-1.5 text-xs text-parch-500">
            <LockIcon width={13} height={13} /> Reveal Hint {waitFor} first
          </span>
        ) : (
          <Button size="sm" variant="secondary" disabled={disabled} onClick={onReveal}>
            Reveal · −{hint.cost} pts
          </Button>
        )}
      </div>
    )
  }
  return (
    <div className="space-y-2 rounded-md border border-gold-400/25 bg-gold-400/5 px-3 py-2.5">
      <div className="flex items-center justify-between text-sm text-gold-200">
        <span className="flex items-center gap-2">
          <Icon width={16} height={16} /> Hint {hint.number}
        </span>
        {hint.used_power && <Badge tone="gold">Free · power</Badge>}
      </div>
      {hint.kind === 'text' && (
        <p className="whitespace-pre-line font-serif text-lg italic leading-snug text-parch-50">{hint.body}</p>
      )}
      {hint.kind === 'location' && (
        <a
          href={hint.url ?? '#'}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 text-sm text-parch-50 underline decoration-gold-400/60 underline-offset-4"
        >
          Open the hinted location <ExternalIcon width={14} height={14} />
        </a>
      )}
      {hint.kind === 'image' && hint.url && <Media url={hint.url} label={`Hint ${hint.number}`} />}
    </div>
  )
}
