import { useEffect, useMemo, useState } from 'react'
import { RankList } from '../../components/RankList'
import { Button, Modal, Notice, Spinner } from '../../components/ui'
import { errorMessage, rpc } from '../../lib/supabase'
import type { SnatchSession } from '../../lib/types'

type Phase = 'loading' | 'peek' | 'allocate' | 'done'

const PEEK_MS = 2000

/**
 * Snatch power: standings flash for two seconds, then the modal swaps to a points-free list of
 * rival teams (random order) where the team distributes its snatch budget.
 */
export function SnatchFlow({ token, onClose }: { token: string; onClose: () => void }) {
  const [phase, setPhase] = useState<Phase>('loading')
  const [session, setSession] = useState<SnatchSession | null>(null)
  const [alloc, setAlloc] = useState<Record<string, number>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [gained, setGained] = useState(0)

  useEffect(() => {
    let cancelled = false
    rpc<SnatchSession>('player_snatch_begin', { p_token: token })
      .then((s) => {
        if (cancelled) return
        setSession(s)
        setPhase('peek')
      })
      .catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [token])

  useEffect(() => {
    if (phase !== 'peek') return
    const t = setTimeout(() => setPhase('allocate'), PEEK_MS)
    return () => clearTimeout(t)
  }, [phase])

  const total = useMemo(() => Object.values(alloc).reduce((a, b) => a + b, 0), [alloc])

  function setAmount(teamId: string, raw: number) {
    if (!session) return
    const v = Math.max(0, Math.min(session.max_per_team, Math.floor(Number.isFinite(raw) ? raw : 0)))
    setAlloc((cur) => ({ ...cur, [teamId]: v }))
  }

  async function submit() {
    if (!session) return
    setBusy(true)
    setError(null)
    try {
      const rows = Object.entries(alloc)
        .filter(([, amount]) => amount > 0)
        .map(([team_id, amount]) => ({ team_id, amount }))
      const got = await rpc<number>('player_snatch_submit', {
        p_token: token,
        p_snatch: session.snatch_id,
        p_alloc: rows,
      })
      setGained(got)
      setPhase('done')
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  if (error && phase === 'loading') {
    return (
      <Modal top open onClose={onClose} title="Snatch Points" footer={<Button onClick={onClose}>Close</Button>}>
        <Notice tone="error">{error}</Notice>
      </Modal>
    )
  }

  if (phase === 'loading' || !session) {
    return (
      <Modal top open blocking title="Snatch Points">
        <div className="flex justify-center py-8 text-gold-300">
          <Spinner size={28} />
        </div>
      </Modal>
    )
  }

  if (phase === 'peek') {
    return (
      <Modal top open blocking title="The standings. Look closely.">
        <RankList rows={session.leaderboard} />
        <div className="mt-4 h-1 overflow-hidden rounded bg-ink-600">
          <div
            className="h-full bg-gold-400"
            style={{ width: '100%', animation: `shrink ${PEEK_MS}ms linear forwards` }}
          />
        </div>
        <style>{'@keyframes shrink{from{width:100%}to{width:0}}'}</style>
      </Modal>
    )
  }

  if (phase === 'done') {
    return (
      <Modal top open onClose={onClose} title="Points snatched" footer={<Button onClick={onClose}>Return to the hunt</Button>}>
        <p className="font-serif text-xl text-parch-50">
          Your team seized <span className="text-gold-300">{gained}</span> points.
        </p>
        <p className="mt-2 text-sm text-parch-300">The affected teams have been notified.</p>
      </Modal>
    )
  }

  const remaining = session.total - total
  return (
    <Modal
      top
      open
      blocking
      wide
      title="Choose your victims"
      footer={
        <>
          <span className="mr-auto self-center text-sm text-parch-300">
            Remaining: <span className={remaining < 0 ? 'text-crimson-400' : 'text-gold-300'}>{remaining}</span> /{' '}
            {session.total}
          </span>
          <Button onClick={submit} loading={busy} disabled={total === 0 || remaining < 0}>
            Snatch {total} points
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-parch-300">
        Take up to {session.max_per_team} points from any one team, {session.total} in total. Scores are hidden,
        so choose wisely. This choice is final.
      </p>
      {error && (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      <ul className="space-y-2">
        {session.targets.map((t) => {
          const v = alloc[t.team_id] ?? 0
          return (
            <li
              key={t.team_id}
              className="flex items-center gap-2 rounded-md border border-ink-600 bg-ink-900/60 px-3 py-2"
            >
              <span className="flex-1 truncate text-sm text-parch-100">{t.name}</span>
              <Button size="sm" variant="ghost" onClick={() => setAmount(t.team_id, v - 10)} aria-label="Less">
                −10
              </Button>
              <input
                type="number"
                min={0}
                max={session.max_per_team}
                value={v}
                onChange={(e) => setAmount(t.team_id, Number(e.target.value))}
                className="w-16 rounded border border-ink-600 bg-ink-900 px-2 py-1 text-center text-sm text-parch-50"
                aria-label={`Points to snatch from ${t.name}`}
              />
              <Button size="sm" variant="ghost" onClick={() => setAmount(t.team_id, v + 10)} aria-label="More">
                +10
              </Button>
            </li>
          )
        })}
      </ul>
    </Modal>
  )
}
