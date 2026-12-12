import { useEffect, useRef } from 'react'

interface Mote {
  x: number
  y: number
  r: number
  vy: number
  drift: number
  phase: number
  hue: number
}

/**
 * The night behind every screen (a negative z-index, so ordinary page content always paints above it): a deep sky, twinkling stars, candlelight at the corners and a few
 * embers drifting upward. Drawn on one small canvas, paused when the tab is hidden, and left still
 * for people who prefer reduced motion.
 */
export function Atmosphere({ density = 34 }: { density?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let w = 0
    let h = 0
    let raf = 0
    let motes: Mote[] = []

    const spawn = (anywhere: boolean): Mote => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : h + 10,
      r: 0.6 + Math.random() * 1.7,
      vy: 0.12 + Math.random() * 0.4,
      drift: 0.15 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
      hue: 38 + Math.random() * 16,
    })

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const count = Math.round(density * Math.min(Math.max((w * h) / (1280 * 800), 0.5), 2))
      motes = Array.from({ length: count }, () => spawn(true))
    }

    const frame = (t: number) => {
      ctx.clearRect(0, 0, w, h)
      for (const m of motes) {
        m.y -= m.vy
        m.x += Math.sin(t / 1800 + m.phase) * 0.2 * m.drift
        if (m.y < -10) Object.assign(m, spawn(false))
        const flicker = 0.55 + 0.45 * Math.sin(t / 700 + m.phase * 3)
        const fade = Math.min(m.y / (h * 0.25), 1) * Math.min((h - m.y) / 60, 1)
        const alpha = Math.max(flicker * fade, 0) * 0.8
        const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 5)
        g.addColorStop(0, `hsla(${m.hue}, 90%, 72%, ${alpha})`)
        g.addColorStop(0.35, `hsla(${m.hue}, 85%, 60%, ${alpha * 0.35})`)
        g.addColorStop(1, 'hsla(40, 80%, 50%, 0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(m.x, m.y, m.r * 5, 0, Math.PI * 2)
        ctx.fill()
      }
      raf = requestAnimationFrame(frame)
    }

    const onVisibility = () => {
      cancelAnimationFrame(raf)
      if (document.visibilityState === 'visible' && !reduce) raf = requestAnimationFrame(frame)
    }

    resize()
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
    if (reduce) {
      frame(0)
      cancelAnimationFrame(raf)
    } else {
      raf = requestAnimationFrame(frame)
    }
    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [density])

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(120% 80% at 50% -15%, #16213a 0%, #0a0f1d 45%, #04050a 100%)',
        }}
      />
      <div className="atmos-stars absolute inset-0" />
      <div className="atmos-stars-b absolute inset-0" />
      {/* candlelight pooling in the lower corners, moonlight from above */}
      <div
        className="absolute inset-0"
        style={{
          background: [
            'radial-gradient(60% 45% at 0% 100%, rgba(224,160,70,0.16), transparent 70%)',
            'radial-gradient(60% 45% at 100% 100%, rgba(224,160,70,0.13), transparent 70%)',
            'radial-gradient(70% 30% at 50% 0%, rgba(120,150,210,0.10), transparent 70%)',
            'radial-gradient(130% 100% at 50% 50%, transparent 55%, rgba(0,0,0,0.55) 100%)',
          ].join(','),
        }}
      />
      <canvas ref={ref} className="absolute inset-0" />
    </div>
  )
}
