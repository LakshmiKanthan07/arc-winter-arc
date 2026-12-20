// Set verification (spec §6.6). The server decides; a tracking issue never blocks the workout.
import type { UnverifiedReason } from '../types'

export interface SetVerification {
  verified: boolean
  unverifiedReason?: UnverifiedReason
}

/** Every new set is camera-counted, so it is verified unless the tracker lost track or saw a second person. */
export const decideSetVerification = (s: { trackingIssue?: UnverifiedReason }): SetVerification =>
  s.trackingIssue ? { verified: false, unverifiedReason: s.trackingIssue } : { verified: true }
