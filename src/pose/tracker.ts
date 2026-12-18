import type { Exercise, SetInput } from '../api/types.tmp'
import { jointAngle, step, type Phase, type Point } from './reps'

/** Tracking lost for longer than this marks the set unverified (spec §6.6). */
export const LOST_MS = 2000

export interface TrackState {
  phase: Phase
  reps: number
  /** When the single tracked person was last seen with a usable angle. */
  lastSeenAt: number | null
  issue: SetInput['trackingIssue'] | null
  /** True on the frame a rep was counted (drives the fire). */
  repNow: boolean
}

export const initialTrack: TrackState = {
  phase: 'unknown',
  reps: 0,
  lastSeenAt: null,
  issue: null,
  repNow: false,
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
  const deg = poses.length === 1 ? jointAngle(exercise, poses[0]!) : null
  if (deg === null) {
    if (s.lastSeenAt !== null && now - s.lastSeenAt > LOST_MS) issue ??= 'tracking_lost'
    return { ...s, issue, repNow: false }
  }
  const r = step(exercise, s.phase, deg)
  return {
    phase: r.phase,
    reps: s.reps + (r.rep ? 1 : 0),
    lastSeenAt: now,
    issue,
    repNow: r.rep,
  }
}
