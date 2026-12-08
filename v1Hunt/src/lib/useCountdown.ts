import { useEffect, useRef, useState } from 'react'

/** Seconds left until `until`, ticking once a second. Calls `onDone` once when it reaches zero. */
export function useCountdown(until: string | null | undefined, onDone?: () => void) {
  const target = until ? new Date(until).getTime() : null
  const [now, setNow] = useState(() => Date.now())
  const fired = useRef<number | null>(null)
  const doneRef = useRef(onDone)

  useEffect(() => {
    doneRef.current = onDone
  })

  useEffect(() => {
    if (target === null) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [target])

  const secondsLeft = target === null ? null : Math.max(Math.ceil((target - now) / 1000), 0)

  useEffect(() => {
    if (target !== null && secondsLeft === 0 && fired.current !== target) {
      fired.current = target
      doneRef.current?.()
    }
  }, [secondsLeft, target])

  return { secondsLeft, label: secondsLeft === null ? '' : formatClock(secondsLeft) }
}

export function formatClock(total: number) {
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}
