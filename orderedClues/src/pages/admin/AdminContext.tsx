import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { q } from '../../lib/adminData'
import { supabase } from '../../lib/supabase'
import type { EventRow } from '../../lib/types'
import { DEFAULT_SETTINGS } from '../../lib/types'
import { useLive } from '../../lib/useLive'

interface Ctx {
  events: EventRow[]
  /** the event the control room is currently working on */
  event: EventRow | null
  /** the event players and volunteers currently see */
  liveEvent: EventRow | null
  setEventId: (id: string) => void
  refreshEvents: () => Promise<void>
  loading: boolean
}

const AdminCtx = createContext<Ctx | null>(null)
const KEY = 'hunt.admin.event'

export function AdminProvider({ children }: { children: ReactNode }) {
  const { data, refresh, loading } = useLive(
    () =>
      q<EventRow[]>(supabase.from('events').select('*').order('created_at', { ascending: true })).then((rows) =>
        rows.map((r) => ({ ...r, settings: { ...DEFAULT_SETTINGS, ...r.settings } })),
      ),
    ['global'],
  )
  const [selected, setSelected] = useState<string | null>(localStorage.getItem(KEY))

  const events = useMemo(() => data ?? [], [data])
  const liveEvent = events.find((e) => e.is_active) ?? null
  const event = events.find((e) => e.id === selected) ?? liveEvent ?? events[0] ?? null

  useEffect(() => {
    if (selected && events.length > 0 && !events.some((e) => e.id === selected)) {
      localStorage.removeItem(KEY)
      setSelected(null)
    }
  }, [events, selected])

  const setEventId = useCallback((id: string) => {
    localStorage.setItem(KEY, id)
    setSelected(id)
  }, [])

  const refreshEvents = useCallback(async () => {
    await refresh()
  }, [refresh])

  const value = useMemo(
    () => ({ events, event, liveEvent, setEventId, refreshEvents, loading }),
    [events, event, liveEvent, setEventId, refreshEvents, loading],
  )
  return <AdminCtx.Provider value={value}>{children}</AdminCtx.Provider>
}

export function useAdmin(): Ctx {
  const ctx = useContext(AdminCtx)
  if (!ctx) throw new Error('useAdmin must be used inside AdminProvider')
  return ctx
}
