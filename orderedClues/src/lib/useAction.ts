import { useCallback, useState } from 'react'
import { errorMessage } from './supabase'

/** Tracks which async action is running and the last error, for button spinners and notices. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async <T>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
    setBusy(key)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError(errorMessage(e))
      return undefined
    } finally {
      setBusy(null)
    }
  }, [])

  return { busy, error, setError, run }
}
