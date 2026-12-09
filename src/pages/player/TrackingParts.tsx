import { useEffect, useState } from 'react'
import { Badge, Button, Card, Modal, Notice } from '../../components/ui'
import { playMood } from '../../lib/sound'
import { errorMessage, rpc } from '../../lib/supabase'
import { EXCUSES } from '../../lib/types'
import type { TrackingInfo } from '../../lib/types'

const RESULT_SHOWN_MS = 30_000

const REMINDER_FRESH_MS = 30 * 60_000

/**
 * What the team needs to hear about tracking:
 *  - a pop-up when the control room pushes the "please log back in" reminder, with a way to say that
 *    a teammate has a problem so they are no longer tracked;
 *  - the outcome of a togetherness check, naming who stands together.
 */
export function TrackingNotices({
  token,
  memberId,
  tracking,
  onChanged,
}: {
  token: string
  memberId: string
  tracking: TrackingInfo
  onChanged: () => Promise<void>
}) {
  const [excusing, setExcusing] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // the reminder shows once per push, and not for one that is long stale
  const nudge = tracking.nudge ?? null
  const nudgeKey = `hunt.nudge.${memberId}`
  const [nudgeSeen, setNudgeSeen] = useState(() => localStorage.getItem(nudgeKey))
  const nudgeOpen = Boolean(nudge && nudge.id !== nudgeSeen && Date.now() - new Date(nudge.at).getTime() < REMINDER_FRESH_MS)
  const closeNudge = () => {
    if (!nudge) return
    localStorage.setItem(nudgeKey, nudge.id)
    setNudgeSeen(nudge.id)
  }
  useEffect(() => {
    if (nudgeOpen) playMood('warning', 3)
  }, [nudgeOpen])

  // only a result that arrives while the screen is open is announced, not the one from before
  const checkedAt = tracking.checked_at ?? null
  const [seen, setSeen] = useState(checkedAt)
  const showResult = Boolean(checkedAt && checkedAt !== seen && tracking.detail)
  useEffect(() => {
    if (!showResult) return
    const t = setTimeout(() => setSeen(checkedAt), RESULT_SHOWN_MS)
    return () => clearTimeout(t)
  }, [showResult, checkedAt])

  async function excuse(reason: string) {
    if (!excusing) return
    setBusy(true)
    setError(null)
    try {
      await rpc('player_set_excuse', { p_token: token, p_member: excusing.id, p_reason: reason })
      setExcusing(null)
      await onChanged()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (!tracking.enabled) return null
  const problems = tracking.problems ?? []
  const detail = tracking.detail
  const apart = tracking.state === 'apart'

  return (
    <>
      {showResult && detail && (
        <Card className={`space-y-2 p-4 ${apart ? 'border-amber-warn/60' : 'border-emerald-500/50'}`}>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10px] uppercase tracking-[0.22em] text-parch-500">Togetherness check</div>
            <button className="text-xs text-parch-500 underline underline-offset-4" onClick={() => setSeen(checkedAt)}>
              Dismiss
            </button>
          </div>
          {tracking.state === 'together' && (
            <p className="font-serif text-lg text-parch-50">Your whole team is together.</p>
          )}
          {apart && <p className="font-serif text-lg text-parch-50">Your team is not all in one place.</p>}
          {tracking.state === 'unknown' && (
            <p className="font-serif text-lg text-parch-50">Not enough phones answered to tell.</p>
          )}
          <ul className="space-y-1.5 text-sm">
            {detail.groups.map((g, i) => (
              <li key={i} className="flex flex-wrap items-center gap-1.5">
                <Badge tone={apart ? 'amber' : 'green'}>{apart ? `Group ${i + 1}` : 'Together'}</Badge>
                <span className="text-parch-100">{g.join(', ')}</span>
              </li>
            ))}
            {detail.silent.length > 0 && (
              <li className="flex flex-wrap items-center gap-1.5">
                <Badge tone="grey">No answer</Badge>
                <span className="text-parch-300">{detail.silent.join(', ')}</span>
              </li>
            )}
          </ul>
        </Card>
      )}

      <Modal
        top
        open={nudgeOpen && !excusing}
        onClose={closeNudge}
        title="Please log back in"
        footer={<Button onClick={closeNudge}>I am back online</Button>}
      >
        <div className="space-y-3">
          <p className="font-serif text-xl leading-snug text-parch-50">
            Ask your team to please log back in to the application, else your team might get blocked.
          </p>
          {problems.length > 0 && (
            <div className="space-y-2">
              <p className="text-sm text-parch-300">We are not able to track:</p>
              {problems.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 rounded-md border border-ink-600 bg-ink-900/60 px-3 py-2">
                  <span className="text-sm text-parch-50">{p.name}</span>
                  <Button size="sm" variant="secondary" onClick={() => setExcusing({ id: p.id, name: p.name })}>
                    Has a problem
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        top
        open={Boolean(excusing)}
        onClose={() => setExcusing(null)}
        title={excusing ? `${excusing.name} has a problem` : ''}
        footer={
          <Button variant="ghost" onClick={() => setExcusing(null)}>
            Cancel
          </Button>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-parch-300">
            What happened? {excusing?.name} will no longer be tracked or counted when the system checks that your team is
            together.
          </p>
          <div className="grid gap-2">
            {EXCUSES.map((r) => (
              <Button key={r} variant="secondary" className="justify-start" disabled={busy} onClick={() => void excuse(r)}>
                {r}
              </Button>
            ))}
          </div>
          {error && <Notice tone="error">{error}</Notice>}
        </div>
      </Modal>
    </>
  )
}

/** The team has been put on hold by the control room : nothing can be done. */
export function HoldPortal({ open, reason }: { open: boolean; reason: string }) {
  return (
    <Modal open={open} blocking title="Your team is on hold">
      <div className="space-y-3 text-center">
        <p className="font-serif text-xl text-parch-50">{reason || 'The control room has paused your hunt.'}</p>
        <p className="text-sm text-parch-300">
          You cannot play until the control room opens your team again. This screen updates by itself.
        </p>
      </div>
    </Modal>
  )
}
