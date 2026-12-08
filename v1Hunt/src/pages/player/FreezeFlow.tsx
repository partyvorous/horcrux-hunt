import { useEffect, useState } from 'react'
import { SnowIcon } from '../../components/icons'
import { Badge, Button, Modal, Notice, Spinner, cx } from '../../components/ui'
import { errorMessage, rpc } from '../../lib/supabase'
import type { FreezeTarget, FreezeTargets } from '../../lib/types'

const stateLabel: Record<FreezeTarget['state'], { text: string; tone: 'green' | 'amber' | 'blue' | 'grey' }> = {
  free: { text: 'Free to move', tone: 'green' },
  in_challenge: { text: 'In a challenge', tone: 'amber' },
  pending: { text: 'Freeze already pending', tone: 'grey' },
  frozen: { text: 'Already frozen', tone: 'blue' },
}

/** Freeze power: pick a rival team. Teams mid-challenge are frozen the moment they finish. */
export function FreezeFlow({ token, onClose }: { token: string; onClose: () => void }) {
  const [targets, setTargets] = useState<FreezeTargets | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [chosen, setChosen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ status: 'pending' | 'active'; name: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    rpc<FreezeTargets>('player_freeze_targets', { p_token: token })
      .then((t) => !cancelled && setTargets(t))
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [token])

  const mins = targets ? Math.max(Math.round(targets.duration_s / 60), 1) : 10
  const pick = targets?.teams.find((t) => t.team_id === chosen)

  async function confirm() {
    if (!pick) return
    setBusy(true)
    setError(null)
    try {
      const res = await rpc<{ status: 'pending' | 'active' }>('player_use_freeze', { p_token: token, p_target: pick.team_id })
      setResult({ status: res.status, name: pick.name })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (result) {
    return (
      <Modal top open onClose={onClose} title="Freeze cast" footer={<Button onClick={onClose}>Return to the hunt</Button>}>
        <div className="space-y-3 text-center">
          <SnowIcon width={40} height={40} className="mx-auto text-slate-blue" />
          {result.status === 'active' ? (
            <p className="font-serif text-xl text-parch-50">
              {result.name} is frozen for {mins} minutes.
            </p>
          ) : (
            <p className="font-serif text-xl text-parch-50">
              {result.name} is in a challenge. The {mins} minute freeze begins the moment they finish.
            </p>
          )}
          <p className="text-sm text-parch-300">Open the Marauder&rsquo;s Map to follow them while the freeze lasts.</p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      top
      open
      onClose={onClose}
      wide
      title="Freeze a team"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!pick} loading={busy} onClick={() => void confirm()}>
            <SnowIcon width={16} height={16} /> {pick ? `Freeze ${pick.name}` : 'Choose a team'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-parch-300">
          The chosen team cannot move or act for {mins} minutes, and you can track them on the Marauder&rsquo;s Map. If a
          team is in the middle of a challenge, the freeze starts only after they finish it.
        </p>
        {error && <Notice tone="error">{error}</Notice>}
        {!targets && !error && (
          <div className="flex justify-center py-6 text-gold-300">
            <Spinner size={26} />
          </div>
        )}
        <ul className="space-y-2">
          {targets?.teams.map((t) => {
            const disabled = t.state === 'frozen' || t.state === 'pending'
            const label = stateLabel[t.state]
            return (
              <li key={t.team_id}>
                <button
                  disabled={disabled}
                  onClick={() => setChosen(t.team_id)}
                  className={cx(
                    'flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-left',
                    chosen === t.team_id ? 'border-gold-400/70 bg-gold-400/10' : 'border-ink-600 bg-ink-900/60',
                    disabled && 'cursor-not-allowed opacity-50',
                  )}
                >
                  <span className="min-w-0 truncate text-sm text-parch-50">{t.name}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    {t.state === 'in_challenge' && (
                      <span className="hidden text-xs text-parch-500 sm:inline">freezes after they finish</span>
                    )}
                    <Badge tone={label.tone}>{label.text}</Badge>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </Modal>
  )
}
