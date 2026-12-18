import { useEffect, useRef, useState } from 'react'
import { intensity, type Run } from './run'

interface Particle {
  x: number
  y: number
  vy: number
  life: number
  size: number
}

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

// Edge-flame fallback: no 2D canvas (old browser, blocked, jsdom) → the same static glow.
const canDraw = () => {
  try {
    return !!document.createElement('canvas').getContext('2d')
  } catch {
    return false
  }
}

/**
 * Rep fire (F12). Particles rise from the bottom edge; their number and height grow with the
 * unbroken run and fade after a 4 s pause. `flare` gives a gentle extra burst on the target rep.
 * No sound, no flashing, no shake. Reduced motion or no canvas → static edge glow that follows the run.
 */
export function FireCanvas({
  run,
  flare,
  now,
  target = 8,
}: {
  run: Run
  flare: boolean
  now: number
  target?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const runRef = useRef(run)
  const flareRef = useRef(flare)
  const targetRef = useRef(target)
  useEffect(() => {
    runRef.current = run
    flareRef.current = flare
    targetRef.current = target
  }, [run, flare, target])

  const [still] = useState(() => reducedMotion() || !canDraw())

  useEffect(() => {
    if (still) return
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const parts: Particle[] = []
    let raf = 0
    let flared = false
    const frame = () => {
      const { width, height } = canvas.getBoundingClientRect()
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      const level = Math.min(1, intensity(runRef.current, Date.now(), targetRef.current))
      // Target rep: one gentle burst of taller flames (once), not a flash.
      if (flareRef.current && !flared)
        for (let i = 0; i < 40; i++)
          parts.push({
            x: Math.random() * width,
            y: height,
            vy: 2.5 + Math.random() * 3,
            life: 1,
            size: 12 + Math.random() * 18,
          })
      flared = flareRef.current
      for (let i = 0; i < Math.round(level * 6); i++)
        parts.push({
          x: Math.random() * width,
          y: height,
          vy: 1 + Math.random() * 2 * (0.5 + level),
          life: 1,
          size: 6 + Math.random() * 14 * level,
        })
      ctx.clearRect(0, 0, width, height)
      ctx.globalCompositeOperation = 'lighter'
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i]!
        p.y -= p.vy
        p.life -= 0.012
        if (p.life <= 0) {
          parts.splice(i, 1)
          continue
        }
        const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size)
        g.addColorStop(0, `rgba(255,200,80,${0.5 * p.life})`)
        g.addColorStop(1, 'rgba(249,115,22,0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        ctx.fill()
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [still])

  if (still) {
    const level = Math.min(1, intensity(run, now, target) + (flare ? 0.2 : 0))
    return (
      <div
        aria-hidden
        data-testid="fire-static"
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow: `inset 0 -40px 60px -20px rgba(249,115,22,${level})`,
        }}
      />
    )
  }
  return (
    <canvas
      ref={ref}
      aria-hidden
      data-testid="fire-canvas"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  )
}
