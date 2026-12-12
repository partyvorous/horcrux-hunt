import { useCallback, useEffect, useRef, useState } from 'react'
import { onBroadcast } from './realtime'

/** A request that never answers (a sleeping phone, a dropped network) must not block every later refresh. */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The server took too long to answer. Retrying…')), ms)
    promise.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

/**
 * Loads data and keeps it fresh. The database pings broadcast channels (empty payload) whenever
 * relevant rows change; each ping triggers a debounced refetch. A slow poll is the safety net.
 */
export function useLive<T>(
  fetcher: () => Promise<T>,
  topics: string[],
  { pollMs = 20000, enabled = true, minGapMs = 1500 }: { pollMs?: number; enabled?: boolean; minGapMs?: number } = {},
) {
  const [data, setData] = useState<T | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const fetcherRef = useRef(fetcher)
  useEffect(() => {
    fetcherRef.current = fetcher
  })
  const inflight = useRef(false)
  const queued = useRef(false)
  const alive = useRef(true)

  const refresh = useCallback(async () => {
    if (inflight.current) {
      queued.current = true
      return
    }
    inflight.current = true
    try {
      do {
        queued.current = false
        try {
          const next = await withTimeout(fetcherRef.current(), 15000)
          if (alive.current) {
            setData(next)
            setError(null)
          }
        } catch (e) {
          if (alive.current) setError(e instanceof Error ? e.message : 'Failed to load')
        }
      } while (queued.current && alive.current)
    } finally {
      inflight.current = false
      if (alive.current) setLoading(false)
    }
  }, [])

  const topicKey = topics.join('|')

  useEffect(() => {
    alive.current = true
    if (!enabled) return
    void refresh()

    // A burst of changes must not become a burst of requests from every screen: refetch at most
    // once per minGapMs, always catching up with one trailing refetch.
    let timer: ReturnType<typeof setTimeout> | undefined
    let last = 0
    const ping = () => {
      if (timer) return
      const wait = Math.max(last + minGapMs - Date.now(), 150)
      timer = setTimeout(() => {
        timer = undefined
        last = Date.now()
        void refresh()
      }, wait)
    }

    const unsubscribers = topicKey
      .split('|')
      .filter(Boolean)
      .map((topic) => onBroadcast(topic, (event) => event === 'changed' && ping()))

    const poll = setInterval(() => void refresh(), pollMs)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onVisible)

    return () => {
      alive.current = false
      clearTimeout(timer)
      clearInterval(poll)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onVisible)
      unsubscribers.forEach((off) => off())
    }
  }, [topicKey, pollMs, enabled, minGapMs, refresh])

  return { data, error, loading, refresh, setData }
}
