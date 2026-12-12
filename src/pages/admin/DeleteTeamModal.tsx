import { useState } from 'react'
import { ConfirmModal, Notice } from '../../components/ui'
import { errorMessage, rpc } from '../../lib/supabase'

/**
 * "Delete team": names the team and says what is lost, then asks the server to remove it
 * (admin_delete_team). Used on the Teams page and the Roster page.
 */
export function DeleteTeamModal({
  team,
  onClose,
  onDeleted,
}: {
  team: { id: string; name: string } | null
  onClose: () => void
  /** called after the team is gone, so the page can refresh its list */
  onDeleted: () => void | Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function close() {
    if (busy) return
    setError(null)
    onClose()
  }

  async function confirm() {
    if (!team) return
    setBusy(true)
    setError(null)
    try {
      await rpc('admin_delete_team', { p_team: team.id })
      setBusy(false)
      onClose()
      await onDeleted()
    } catch (e) {
      setBusy(false)
      setError(errorMessage(e))
    }
  }

  return (
    <ConfirmModal
      open={Boolean(team)}
      danger
      busy={busy}
      title={team ? `Delete ${team.name}?` : ''}
      body={
        team && (
          <div className="space-y-3">
            <p>
              <strong className="text-gold-300">{team.name}</strong> will be removed for good. This cannot be undone.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-parch-300">
              <li>Every player on the team is logged out and loses access. They see the sign-in screen again.</li>
              <li>Its score and the whole points history are erased.</li>
              <li>Its progress is erased: clues finished or skipped, hints revealed, and any clue opened for it.</li>
              <li>The powers it holds and its place in any queue go too. If it is on its way, waiting or being served, the volunteer is told and it disappears from their list.</li>
            </ul>
            {error && <Notice tone="error">{error}</Notice>}
          </div>
        )
      }
      confirmLabel="Delete team"
      onClose={close}
      onConfirm={() => void confirm()}
    />
  )
}
