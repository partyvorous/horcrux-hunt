/**
 * The server is the clock. A phone's own clock may be minutes off, so every state read that carries
 * the server's time (`server_now`) tells us how far this device is from it. Countdowns that depend
 * on a deadline set by the server (timed missions) read the time through here.
 */
let offsetMs = 0

/**
 * Records the difference between the server's clock and this device's. `sentAt` is when the request
 * went out: the server stamped its time somewhere between then and now, so the middle of that
 * window is the best estimate of when the stamp was made.
 */
export function syncServerClock(serverNow: string | null | undefined, sentAt: number) {
  if (!serverNow) return
  const server = Date.parse(serverNow)
  if (!Number.isFinite(server)) return
  offsetMs = server - (sentAt + Date.now()) / 2
}

/** The current time on the server's clock, in milliseconds. */
export function serverNowMs(): number {
  return Date.now() + offsetMs
}
