import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { SnapeCurtain } from '../components/SnapeCurtain'
import { DarkLord, DeathEater, Warden } from '../story/Avatars'
import { Cinematic } from '../story/Cinematic'
import { Film2, FILM2_SECONDS } from '../story2/Film2'
import { Film3, FILM3_SECONDS } from '../story3/Film3'
import { Film4, FILM4_SECONDS } from '../story4/Film4'
import { TOTAL_SECONDS, VESSELS } from '../story/helpers'

/**
 * The opening story, played full screen. Open /story, press Begin, and put it on the projector.
 *   Space  pause or resume      ← →  back or forward 10 seconds      F  full screen      M  mute      Home  restart
 * Behind the scenes it also serves the exporter (scripts/render-story.py):
 *   ?t=75           one still frame at 75 seconds
 *   ?render         waits for window.__setT(seconds) and nothing else (frame-by-frame video)
 *   ?avatar=warden  a single animated character on a transparent background (warden, death, dark, snape, row)
 */
const params = new URLSearchParams(window.location.search)
const film = params.get('film')
const film2 = film === '2'
const film3 = film === '3'
const film4 = film === '4'
const TOTAL = film4 ? FILM4_SECONDS : film3 ? FILM3_SECONDS : film2 ? FILM2_SECONDS : TOTAL_SECONDS
const MUSIC = film4 ? '/story4/film.mp3' : film3 ? (params.get('teams') === '8' ? '/story3/film8.mp3' : '/story3/film.mp3') : film2 ? '/story2/film.mp3' : '/story/music.mp3'

function Avatar({ kind, t }: { kind: string; t: number }) {
  const box = { width: '100vw', height: '100vh' } as const
  const one = (node: React.ReactNode) => (
    <div className="flex items-center justify-center" style={box}>
      {node}
    </div>
  )
  const h = { height: '96vh', width: 'auto' } as const
  if (kind === 'death') return one(<DeathEater t={t} style={h} />)
  if (kind === 'dark') return one(<DarkLord t={t} style={{ height: '96vh', width: 'auto' }} />)
  if (kind === 'snape') {
    // closed, parts, watches, closes again: a six-second loop
    const k = t % 6
    const open = Math.min(Math.max((k - 0.8) / 1.2, 0), 1) * (1 - Math.min(Math.max((k - 4.4) / 1.2, 0), 1))
    return one(
      <div style={{ height: '90vh', aspectRatio: '56 / 68' }}>
        <SnapeCurtain peeking={false} openness={open * open * (3 - 2 * open)} t={t} style={{ width: '100%', height: '100%' }} />
      </div>,
    )
  }
  if (kind === 'row') {
    return (
      <div className="flex items-end justify-center gap-[1vw]" style={box}>
        {VESSELS.map((v, i) => (
          <Warden key={v.name} color={v.color} t={t + i * 0.7} seed={i} style={{ height: '80vh', width: 'auto' }} />
        ))}
      </div>
    )
  }
  const idx = Math.max(0, VESSELS.findIndex((v) => v.color.toLowerCase() === `#${params.get('c')}`.toLowerCase()))
  return one(<Warden color={VESSELS[idx].color} t={t} seed={idx} style={h} />)
}

export default function Story() {
  const staticT = params.get('t')
  const render = params.has('render')
  const avatar = params.get('avatar')
  const exporting = render || avatar !== null || staticT !== null

  const [t, setT] = useState(Number(staticT ?? 0))
  const [started, setStarted] = useState(exporting)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [hint, setHint] = useState(true)
  const audio = useRef<HTMLAudioElement | null>(null)
  const tRef = useRef(t)
  useEffect(() => {
    tRef.current = t
  }, [t])

  useEffect(() => {
    const root = document.documentElement
    root.classList.add('story-clean')
    if (avatar !== null) root.classList.add('story-transparent')
    return () => root.classList.remove('story-clean', 'story-transparent')
  }, [avatar])

  // the exporter sets the clock and waits for the next paint
  useEffect(() => {
    if (!render && avatar === null) return
    const w = window as unknown as { __setT?: (s: number) => Promise<void> }
    w.__setT = (s: number) =>
      new Promise<void>((resolve) => {
        // commit the new frame now; the exporter's screenshot forces the paint (timers run even in a hidden tab)
        flushSync(() => setT(s))
        setTimeout(resolve, 20)
      })
    return () => {
      delete w.__setT
    }
  }, [render, avatar])

  const seek = useCallback((s: number) => {
    const next = Math.min(Math.max(s, 0), TOTAL)
    setT(next)
    if (audio.current) audio.current.currentTime = next
  }, [])

  // live playback: the music is the clock while it plays, otherwise the wall clock
  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const a = audio.current
      const next = a && !a.paused && a.readyState > 2 ? a.currentTime : tRef.current + (now - last) / 1000
      last = now
      if (next >= TOTAL) {
        setT(TOTAL)
        setPlaying(false)
        return
      }
      setT(next)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing])

  useEffect(() => {
    const a = audio.current
    if (!a) return
    if (playing) void a.play().catch(() => undefined)
    else a.pause()
  }, [playing])

  useEffect(() => {
    if (exporting) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        e.preventDefault()
        setPlaying((p) => !p)
      } else if (e.key === 'ArrowRight') seek(tRef.current + 10)
      else if (e.key === 'ArrowLeft') seek(tRef.current - 10)
      else if (e.key === 'Home') seek(0)
      else if (e.key.toLowerCase() === 'f') void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
      else if (e.key.toLowerCase() === 'm') setMuted((m) => !m)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [exporting, seek])

  useEffect(() => {
    if (!started || exporting) return
    const id = setTimeout(() => setHint(false), 5000)
    return () => clearTimeout(id)
  }, [started, exporting])

  if (avatar !== null) return <Avatar kind={avatar} t={t} />

  if (!started) {
    return (
      <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-[#03040a] text-center">
        <p className="font-sans text-sm uppercase tracking-[0.5em] text-gold-200/80">Partyvorous presents</p>
        <h1 className="gold-text font-display text-5xl uppercase tracking-[0.12em]">The Horcrux Hunt</h1>
        <button
          onClick={() => {
            setStarted(true)
            setPlaying(true)
            if (audio.current) audio.current.currentTime = 0
          }}
          className="rounded-md bg-gradient-to-b from-gold-300 to-gold-500 px-8 py-3 font-medium text-ink-950 hover:brightness-110"
        >
          Begin the story
        </button>
        <p className="max-w-md text-xs text-parch-500">
          Space pauses, the arrow keys move 10 seconds, F goes full screen, M mutes. Turn the sound up and put it on the projector.
        </p>
        <audio ref={audio} src={MUSIC} preload="auto" />
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black">
      {film4 ? <Film4 t={t} /> : film3 ? <Film3 t={t} /> : film2 ? <Film2 t={t} /> : <Cinematic t={t} />}
      {!exporting && <audio ref={audio} src={MUSIC} muted={muted} preload="auto" />}
      {!exporting && (
        <div className={`pointer-events-none absolute inset-x-0 bottom-3 flex justify-center transition-opacity duration-700 ${hint || !playing ? 'opacity-100' : 'opacity-0'}`}>
          <p className="rounded-full bg-black/60 px-4 py-1.5 text-xs text-parch-300">
            {playing ? 'Space pauses' : 'Paused. Space to resume'} · ← → move 10 s · F full screen · M {muted ? 'unmute' : 'mute'} · {Math.floor(t / 60)}:{String(Math.floor(t % 60)).padStart(2, '0')}
          </p>
        </div>
      )}
    </div>
  )
}
