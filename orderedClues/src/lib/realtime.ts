import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from './supabase'

/**
 * One broadcast channel per topic, shared by every component that listens to it. supabase-js
 * hands back the same channel for a repeated name, so listening twice directly would throw.
 * Teardown is delayed briefly so React StrictMode's mount/unmount/mount does not race.
 */
interface Entry {
  channel: RealtimeChannel
  listeners: Set<(event: string) => void>
  teardown?: ReturnType<typeof setTimeout>
}

const entries = new Map<string, Entry>()

export function onBroadcast(topic: string, cb: (event: string) => void): () => void {
  let entry = entries.get(topic)
  if (!entry) {
    const listeners = new Set<(event: string) => void>()
    const channel = supabase
      .channel(topic)
      .on('broadcast', { event: '*' }, (payload) => {
        listeners.forEach((l) => l(String(payload.event)))
      })
      .subscribe()
    entry = { channel, listeners }
    entries.set(topic, entry)
  }
  clearTimeout(entry.teardown)
  entry.teardown = undefined
  entry.listeners.add(cb)

  const current = entry
  return () => {
    current.listeners.delete(cb)
    if (current.listeners.size > 0) return
    current.teardown = setTimeout(() => {
      if (current.listeners.size === 0 && entries.get(topic) === current) {
        entries.delete(topic)
        void supabase.removeChannel(current.channel)
      }
    }, 1500)
  }
}
