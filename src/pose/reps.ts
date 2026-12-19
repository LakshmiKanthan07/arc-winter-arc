import type { Exercise } from '../api/types'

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

/** Below this a landmark is treated as a guess (MediaPipe invents joints when nobody is there). */
export const MIN_VISIBILITY = 0.7
/** The far side, seen side-on, only has to be there. */
export const FAR_SIDE_VISIBILITY = 0.3

const vis = (p: Point | undefined) => (p ? (p.visibility ?? 1) : 0)

/** Index into JOINTS of the better-visible side, or null if neither side is clear enough. */
function bestSide(exercise: Exercise, lm: Point[], minVisibility: number): number | null {
  let best: { v: number; side: number } | null = null
  JOINTS[exercise].forEach(([i, j, k], side) => {
    const v = Math.min(vis(lm[i]), vis(lm[j]), vis(lm[k]))
    if (v >= minVisibility && (!best || v > best.v)) best = { v, side }
  })
  return (best as { side: number } | null)?.side ?? null
}

/** Joint angle from the better-visible side (camera is side-on), or null if neither side is visible. */
export function jointAngle(
  exercise: Exercise,
  landmarks: Point[],
  minVisibility = MIN_VISIBILITY,
): number | null {
  const side = bestSide(exercise, landmarks, minVisibility)
  if (side === null) return null
  const [i, j, k] = JOINTS[exercise][side]!
  return angle(landmarks[i]!, landmarks[j]!, landmarks[k]!)
}

/** One frame's measurements for counting, or null when no whole person is clearly in view. */
export interface Measure {
  deg: number
  /** Hip height (image y, grows downward) and shoulder–hip length, for squat depth. */
  hipY: number
  torso: number
  /** Angle hip–shoulder–elbow: about 0 with the upper arm down by the side. */
  upperArm: number
}

export function measure(exercise: Exercise, lm: Point[]): Measure | null {
  const side = bestSide(exercise, lm, MIN_VISIBILITY)
  if (side === null) return null
  // A real person, side-on: the counted side's shoulder and hip clear, the far side's at least
  // present (MediaPipe reports the hidden side low, but not near zero, when someone is there).
  const far = 1 - side
  if (vis(lm[11 + side]) < MIN_VISIBILITY || vis(lm[23 + side]) < MIN_VISIBILITY) return null
  if (vis(lm[11 + far]) < FAR_SIDE_VISIBILITY || vis(lm[23 + far]) < FAR_SIDE_VISIBILITY)
    return null
  const [i, j, k] = JOINTS[exercise][side]!
  const shoulder = lm[11 + side]!
  const hip = lm[23 + side]!
  return {
    deg: angle(lm[i]!, lm[j]!, lm[k]!),
    hipY: hip.y,
    torso: Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y),
    upperArm: angle(hip, shoulder, lm[13 + side]!),
  }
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
