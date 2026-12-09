import { Button } from '../../components/ui'
import { rpc } from '../../lib/supabase'
import { useAction } from '../../lib/useAction'
import { useAdmin } from './AdminContext'
import { ErrorLine } from './shared'

/**
 * The master switch for tracking. Off, no phone reports a position or pings, and every check
 * (togetherness, silent members, the Marauder's Map positions) pauses: the relief valve if the
 * server is struggling.
 */
export function TrackingSwitch() {
  const { event, refreshEvents } = useAdmin()
  const { busy, error, run } = useAction()
  if (!event) return null
  const on = event.settings.tracking_enabled !== 0

  async function toggle() {
    if (!event) return
    const res = await run('tracking', () => rpc('admin_set_tracking', { p_event: event.id, p_on: !on }))
    if (res !== undefined) await refreshEvents()
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3 rounded-lg border border-ink-600 bg-ink-900/60 px-3 py-2">
        <span className={`h-2.5 w-2.5 rounded-full ${on ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-parch-600'}`} />
        <div className="text-sm">
          <div className="text-parch-50">Tracking is {on ? 'on' : 'off'}</div>
          <div className="text-[11px] text-parch-500">{on ? 'Phones ping and report positions' : 'Nothing is being sent'}</div>
        </div>
        <Button size="sm" variant={on ? 'secondary' : 'primary'} loading={busy === 'tracking'} onClick={() => void toggle()}>
          {on ? 'Stop tracking' : 'Start tracking'}
        </Button>
      </div>
      <ErrorLine message={error} />
    </div>
  )
}
