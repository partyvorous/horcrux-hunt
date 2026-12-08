import type { Mood } from './types'

/**
 * Synthesised alert sounds (no audio files to ship). Browsers only allow audio after a user
 * gesture, so installAudioUnlock() resumes the context on the first tap or key press.
 */
let ctx: AudioContext | null = null
let master: GainNode | null = null

function ensure(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!ctx) {
    ctx = new Ctor()
    master = ctx.createGain()
    master.gain.value = 0.9
    master.connect(ctx.destination)
  }
  return ctx
}

export function unlockAudio() {
  const c = ensure()
  if (c && c.state !== 'running') void c.resume()
}

export function audioReady() {
  return ctx?.state === 'running'
}

export function installAudioUnlock() {
  const handler = () => unlockAudio()
  for (const ev of ['pointerdown', 'touchstart', 'keydown'] as const) {
    window.addEventListener(ev, handler, { passive: true })
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, peak: number) {
  const c = ctx
  if (!c || !master) return
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, start)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(gain)
  gain.connect(master)
  osc.start(start)
  osc.stop(start + dur + 0.05)
}

/** Soft bell chimes, repeated. */
function info(seconds: number) {
  const c = ctx!
  const t0 = c.currentTime + 0.05
  const notes = [659.25, 880, 783.99, 987.77]
  for (let i = 0, t = 0; t < seconds; i++, t += 0.85) {
    const f = notes[i % notes.length]
    tone(f, t0 + t, 1.4, 'sine', 0.32)
    tone(f * 2, t0 + t, 0.8, 'sine', 0.08)
  }
}

/** Rising arpeggio, repeated. */
function happy(seconds: number) {
  const c = ctx!
  const t0 = c.currentTime + 0.05
  const arp = [523.25, 659.25, 783.99, 1046.5, 783.99, 659.25]
  for (let i = 0, t = 0; t < seconds; i++, t += 0.28) {
    tone(arp[i % arp.length], t0 + t, 0.5, 'triangle', 0.3)
  }
}

/** Two-tone alert. */
function warning(seconds: number) {
  const c = ctx!
  const t0 = c.currentTime + 0.05
  for (let i = 0, t = 0; t < seconds; i++, t += 0.4) {
    tone(i % 2 === 0 ? 880 : 622.25, t0 + t, 0.34, 'square', 0.16)
  }
}

/** Loud rising and falling siren, for volunteers. */
function siren(seconds: number) {
  const c = ctx!
  if (!master) return
  const t0 = c.currentTime + 0.05
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = 'sawtooth'
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(0.45, t0 + 0.1)
  gain.gain.setValueAtTime(0.45, t0 + seconds - 0.2)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds)
  const step = 0.75
  osc.frequency.setValueAtTime(600, t0)
  for (let t = 0, up = true; t < seconds; t += step, up = !up) {
    osc.frequency.linearRampToValueAtTime(up ? 1250 : 600, t0 + t + step)
  }
  osc.connect(gain)
  gain.connect(master)
  osc.start(t0)
  osc.stop(t0 + seconds + 0.1)
}

export function playMood(mood: Mood, seconds = 4.5) {
  const c = ensure()
  if (!c) return
  const run = () => {
    if (mood === 'happy') happy(seconds)
    else if (mood === 'warning') warning(seconds)
    else info(seconds)
  }
  if (c.state === 'running') run()
  else void c.resume().then(run).catch(() => undefined)
}

export function playSiren(seconds = 5) {
  const c = ensure()
  if (!c) return
  if (c.state === 'running') siren(seconds)
  else void c.resume().then(() => siren(seconds)).catch(() => undefined)
}
