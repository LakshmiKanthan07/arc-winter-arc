import type { Exercise } from '../api/types.tmp'

export interface Point {
  x: number
  y: number
  visibility?: number
}

/** Angle ABC in degrees (0–180), B is the joint. */
export function angle(a: Point, b: Point, c: Point): number {
  const ab = Math.atan2(a.y - b.y, a.x - b.x)
  const cb = Math.atan2(c.y - b.y, c.x - b.x)
  let deg = Math.abs(((ab - cb) * 180) / Math.PI)
  if (deg > 180) deg = 360 - deg
  return deg
}

/** Spec §7 thresholds. One rep = a full down then up. */
export const THRESHOLDS: Record<Exercise, { down: number; up: number }> = {
  squat: { down: 100, up: 160 },
  pushup: { down: 90, up: 155 },
  curl: { down: 50, up: 150 },
}

// MediaPipe Pose landmark indices [left, right] for the three joints of each angle.
const JOINTS: Record<Exercise, [number, number, number][]> = {
  squat: [
    [23, 25, 27], // hip–knee–ankle
    [24, 26, 28],
  ],
  pushup: [
    [11, 13, 15], // shoulder–elbow–wrist
    [12, 14, 16],
  ],
  curl: [
    [11, 13, 15],
    [12, 14, 16],
  ],
}

/** Joint angle from the better-visible side (camera is side-on), or null if neither side is visible. */
export function jointAngle(
  exercise: Exercise,
  landmarks: Point[],
  minVisibility = 0.5,
): number | null {
  let best: { vis: number; deg: number } | null = null
  for (const [i, j, k] of JOINTS[exercise]) {
    const a = landmarks[i]
    const b = landmarks[j]
    const c = landmarks[k]
    if (!a || !b || !c) continue
    const vis = Math.min(a.visibility ?? 1, b.visibility ?? 1, c.visibility ?? 1)
    if (vis >= minVisibility && (!best || vis > best.vis)) best = { vis, deg: angle(a, b, c) }
  }
  return best?.deg ?? null
}

export type Phase = 'unknown' | 'up' | 'down'

/** Rep state machine. Must be seen 'up' first, then 'down', then 'up' again to count. */
export function step(
  exercise: Exercise,
  phase: Phase,
  deg: number,
): { phase: Phase; rep: boolean } {
  const t = THRESHOLDS[exercise]
  if (phase !== 'down' && deg < t.down)
    return { phase: phase === 'up' ? 'down' : phase, rep: false }
  if (deg > t.up) return { phase: 'up', rep: phase === 'down' }
  return { phase, rep: false }
}
