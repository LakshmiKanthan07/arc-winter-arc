import type { Exercise, SetInput } from '../api/types'
import { measure, step, type Phase, type Point } from './reps'

/** Tracking lost for longer than this, with a rep counted afterwards, marks the set unverified (§6.6). */
export const LOST_MS = 2000
/** A phase change must hold this many frames in a row (ignores one-frame landmark jumps). */
export const HOLD_FRAMES = 3
/** A rep faster than this, from going down to standing back up, is noise. */
export const MIN_REP_MS = 400
/** Squat: the hips must drop at least this share of the torso length. */
export const MIN_HIP_DROP = 0.25
/** Curl: the upper arm stays by the side; swinging the whole arm isn't a curl. */
export const MAX_UPPER_ARM_DEG = 50
export const MAX_UPPER_ARM_SWING = 30

export interface TrackState {
  phase: Phase
  reps: number
  /** When the single tracked person was last seen with a usable angle. */
  lastSeenAt: number | null
  issue: SetInput['trackingIssue'] | null
  /** Out of view for over LOST_MS at some point; only a rep counted after it sets the issue. */
  lost: boolean
  /** True on the frame a rep was counted (drives the fire). */
  repNow: boolean
  /** No whole person clearly in view on this frame. */
  outOfView: boolean
  /** A phase change waiting to hold for HOLD_FRAMES frames. */
  pending: { phase: Phase; frames: number; since: number } | null
  /** When the current 'down' began. */
  downAt: number | null
  /** Ranges seen since the last 'up', for the depth and swing checks. */
  range: { hipMin: number; hipMax: number; armMin: number; armMax: number; torso: number } | null
}

export const initialTrack: TrackState = {
  phase: 'unknown',
  reps: 0,
  lastSeenAt: null,
  issue: null,
  lost: false,
  repNow: false,
  outOfView: false,
  pending: null,
  downAt: null,
  range: null,
}

/** Advance one video frame. `poses` is MediaPipe's landmarks list (numPoses: 2). */
export function track(
  s: TrackState,
  exercise: Exercise,
  poses: Point[][],
  now: number,
): TrackState {
  // The first issue seen sticks for the set; counting still carries on so the user isn't blocked.
  let issue = s.issue
  if (poses.length >= 2) issue ??= 'second_person'
  // Two people: can't tell who to count, so skip the frame (the set is already marked).
  if (poses.length >= 2) return { ...s, issue, repNow: false }
  const m = poses.length === 1 ? measure(exercise, poses[0]!) : null
  if (m === null) {
    // Nobody clearly in view: start over, so a half rep before and after never adds up.
    return {
      ...s,
      issue,
      lost: s.lost || (s.lastSeenAt !== null && now - s.lastSeenAt > LOST_MS),
      repNow: false,
      outOfView: true,
      phase: 'unknown',
      pending: null,
      range: null,
    }
  }
  const r = {
    ...(s.range ?? {
      hipMin: m.hipY,
      hipMax: m.hipY,
      armMin: m.upperArm,
      armMax: m.upperArm,
      torso: m.torso,
    }),
  }
  r.hipMin = Math.min(r.hipMin, m.hipY)
  r.hipMax = Math.max(r.hipMax, m.hipY)
  r.armMin = Math.min(r.armMin, m.upperArm)
  r.armMax = Math.max(r.armMax, m.upperArm)
  r.torso = Math.max(r.torso, m.torso)
  const base = { ...s, issue, lastSeenAt: now, repNow: false, outOfView: false, range: r }

  const next = step(exercise, s.phase, m.deg)
  if (next.phase === s.phase) return { ...base, pending: null }
  const pending =
    s.pending?.phase === next.phase
      ? { ...s.pending, frames: s.pending.frames + 1 }
      : { phase: next.phase, frames: 1, since: now }
  if (pending.frames < HOLD_FRAMES) return { ...base, pending }

  if (next.phase === 'down') return { ...base, phase: 'down', pending: null, downAt: pending.since }
  // Back up: a rep only if it took long enough and moved like the exercise.
  const counted =
    next.rep && s.downAt !== null && now - s.downAt >= MIN_REP_MS && moved(exercise, r)
  // Walking up to the phone to tap Finish is a gap too, so it matters only if a rep follows.
  if (counted && s.lost) issue ??= 'tracking_lost'
  return {
    ...base,
    issue,
    phase: 'up',
    pending: null,
    downAt: null,
    range: null,
    reps: s.reps + (counted ? 1 : 0),
    repNow: counted,
  }
}

function moved(exercise: Exercise, r: NonNullable<TrackState['range']>) {
  if (exercise === 'squat') return r.hipMax - r.hipMin >= MIN_HIP_DROP * r.torso
  if (exercise === 'curl')
    return r.armMax <= MAX_UPPER_ARM_DEG && r.armMax - r.armMin <= MAX_UPPER_ARM_SWING
  return true
}
