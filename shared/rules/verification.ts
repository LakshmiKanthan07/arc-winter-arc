// Set verification (spec §6.6). The server decides; a failure never blocks the workout.
import type { Method, UnverifiedReason } from '../types'

export type TrackingIssue = 'tracking_lost' | 'second_person'

export interface SetVerificationInput {
  method: Method
  trackingIssue?: TrackingIssue
  faceConsent: boolean
  faceEnrolled: boolean
  faceCheckId?: string
  /** The caller's own face check for `faceCheckId`, resolved server-side (Day 4). */
  faceCheck?: { passed: boolean; reason?: UnverifiedReason }
  /** True when this check already verified another set: one still verifies one set (§6.6). */
  faceCheckUsed?: boolean
}

export interface SetVerification {
  verified: boolean
  unverifiedReason?: UnverifiedReason
}

/** First match wins, in the order documented in docs/api-contract.md. */
export const decideSetVerification = (s: SetVerificationInput): SetVerification => {
  if (s.method !== 'camera') return { verified: false }
  if (s.trackingIssue) return { verified: false, unverifiedReason: s.trackingIssue }
  if (!s.faceConsent) return { verified: false, unverifiedReason: 'no_consent' }
  if (!s.faceEnrolled) return { verified: false, unverifiedReason: 'no_face_enrolled' }
  if (!s.faceCheckId || !s.faceCheck) return { verified: false, unverifiedReason: 'check_error' }
  // shortcut: reuse reports check_error; switch to a 'check_reused' reason if data adds one.
  if (s.faceCheckUsed) return { verified: false, unverifiedReason: 'check_error' }
  if (!s.faceCheck.passed)
    return { verified: false, unverifiedReason: s.faceCheck.reason ?? 'face_mismatch' }
  return { verified: true }
}
