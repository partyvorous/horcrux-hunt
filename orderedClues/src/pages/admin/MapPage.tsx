import { MarauderMap } from '../../components/MarauderMap'
import { rpc } from '../../lib/supabase'
import type { MapSnapshot } from '../../lib/types'
import { useAdmin } from './AdminContext'
import { AreaPicker } from './AreaPicker'
import { PageHeader, RequireEvent } from './shared'

export function MapPage() {
  const { refreshEvents } = useAdmin()
  return (
    <RequireEvent>
      {(event) => (
        <div className="space-y-4">
          <PageHeader
            title="Marauder's Map"
            subtitle="Every member's exact position while this page is open. Phones report every 10 seconds, only when someone is watching a map."
          />
          <AreaPicker event={event} onSaved={refreshEvents} />
          <div className="frame h-[72vh] overflow-hidden rounded-xl">
            <MarauderMap fullscreen fetchSnapshot={() => rpc<MapSnapshot>('admin_map', { p_event: event.id })} />
          </div>
        </div>
      )}
    </RequireEvent>
  )
}
