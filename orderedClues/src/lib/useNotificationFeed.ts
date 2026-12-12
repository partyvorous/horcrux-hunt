import { useCallback, useEffect, useRef, useState } from 'react'
import { playChime, playMood } from './sound'
import type { AppNotification } from './types'

export interface Toast extends AppNotification {
  key: string
}

interface Options {
  /** localStorage key that remembers the last notification id already announced */
  storageKey: string
  /** kinds that should ring the bell instead of the mood tone */
  chimeKinds?: string[]
  chimeSeconds?: number
  moodSeconds?: number
}

/**
 * Turns a list of notifications (newest first) into on-screen toasts plus a sound for anything
 * that arrived since the last visit. History present on first load is never replayed.
 */
export function useNotificationFeed(items: AppNotification[] | undefined, opts: Options) {
  const { storageKey, chimeKinds = [], chimeSeconds = 3.6, moodSeconds = 4.5 } = opts
  const [toasts, setToasts] = useState<Toast[]>([])
  const primed = useRef(false)

  useEffect(() => {
    if (!items) return
    const stored = Number(localStorage.getItem(storageKey) ?? '0')
    const maxId = items.reduce((m, n) => Math.max(m, n.id), 0)

    if (!primed.current) {
      primed.current = true
      if (!stored) {
        localStorage.setItem(storageKey, String(maxId))
        return
      }
    }
    const fresh = items.filter((n) => n.id > stored).sort((a, b) => a.id - b.id)
    if (fresh.length === 0) return
    localStorage.setItem(storageKey, String(maxId))

    setToasts((cur) => [...cur, ...fresh.map((n) => ({ ...n, key: `${n.id}` }))].slice(-6))

    const latest = fresh[fresh.length - 1]
    const chimed = fresh.find((n) => chimeKinds.includes(n.kind))
    if (chimed) playChime(chimeSeconds)
    else playMood(latest.mood, moodSeconds)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, storageKey])

  const dismiss = useCallback((key: string) => {
    setToasts((cur) => cur.filter((t) => t.key !== key))
  }, [])

  return { toasts, dismiss }
}
