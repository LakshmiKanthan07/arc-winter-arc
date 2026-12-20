import { useEffect, useRef, useState, type RefObject } from 'react'
import { drawFlames, toBody, type PoseFrame } from './flames'
import { intensity, type Run } from './run'

/** Enough for crisp edges; more only costs fill time on a phone. */
const MAX_PIXEL_RATIO = 1.5
/** Average seconds per frame above which the fire drops to 1× resolution (about 36 fps). */
const SLOW_FRAME = 0.028
/** A pose older than this means the person is out of view: move the flames to the bottom edge. */
const POSE_FRESH_MS = 250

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
 * Rep fire (F12). Flames climb the person's outline as the unbroken run grows, turn from blue to
 * gold, and fade after a 4 s pause. `flare` gives one gentle burst on the target rep. The person is
 * cut out, so their video is never covered. No pose → flames along the bottom edge.
 * No sound, no flashing, no shake. Reduced motion or no canvas → static edge glow that follows the run.
 */
export function FireCanvas({
  run,
  flare,
  now,
  target = 8,
  pose,
}: {
  run: Run
  flare: boolean
  now: number
  target?: number
  /** Latest pose, written by the camera loop. A ref, so a new pose doesn't re-render. */
  pose?: RefObject<PoseFrame | null>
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
    let raf = 0
    let last = performance.now()
    let level = 0
    let onBody = 0
    let burstAt: number | null = null
    let average = 1 / 60
    let maxRatio = MAX_PIXEL_RATIO
    const frame = (ms: number) => {
      const dt = Math.min(0.1, (ms - last) / 1000)
      last = ms
      average += (dt - average) * 0.03
      if (average > SLOW_FRAME) maxRatio = 1 // stays there: switching back and forth would show
      const ratio = Math.min(maxRatio, window.devicePixelRatio || 1)
      const { clientWidth: width, clientHeight: height } = canvas
      const pixelW = Math.round(width * ratio)
      const pixelH = Math.round(height * ratio)
      if (canvas.width !== pixelW || canvas.height !== pixelH) {
        canvas.width = pixelW
        canvas.height = pixelH
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
      // Ease towards each new level, so size and colour glide instead of jumping on a rep.
      const goal = Math.min(1, intensity(runRef.current, Date.now(), targetRef.current))
      level += (goal - level) * Math.min(1, dt * 4)
      if (!flareRef.current) burstAt = null
      else burstAt ??= ms
      const found = pose?.current ?? null
      const body = found && toBody(found, width, height)
      const fresh = body !== null && Date.now() - found!.at < POSE_FRESH_MS
      onBody = Math.max(0, Math.min(1, onBody + (fresh ? dt : -dt) * 4))
      drawFlames(ctx, {
        width,
        height,
        time: ms / 1000,
        level,
        burstMs: burstAt === null ? null : ms - burstAt,
        body: onBody > 0 ? body : null,
        onBody,
      })
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
  }, [still, pose])

  if (still) {
    const level = Math.min(1, intensity(run, now, target) + (flare ? 0.2 : 0))
    return (
      <div
        aria-hidden
        data-testid="fire-static"
        className="pointer-events-none absolute inset-0"
        style={{
          boxShadow: `inset 0 -40px 60px -20px rgba(255,107,53,${level})`,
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
