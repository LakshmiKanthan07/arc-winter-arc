import { describe, expect, it } from 'vitest'
import { decideSetVerification, type SetVerificationInput } from './verification'

const base: SetVerificationInput = {
  method: 'camera',
  faceConsent: true,
  faceEnrolled: true,
  faceCheckId: 'f1',
  faceCheck: { passed: true },
}

describe('decideSetVerification', () => {
  it('verifies a camera set with a passed face check', () => {
    expect(decideSetVerification(base)).toEqual({ verified: true })
  })
  it('never penalises timer/manual sets with a reason', () => {
    expect(decideSetVerification({ ...base, method: 'manual' })).toEqual({ verified: false })
    expect(decideSetVerification({ ...base, method: 'timer' })).toEqual({ verified: false })
  })
  it.each([
    [{ trackingIssue: 'second_person' as const }, 'second_person'],
    [{ trackingIssue: 'tracking_lost' as const }, 'tracking_lost'],
    [{ faceConsent: false }, 'no_consent'],
    [{ faceEnrolled: false }, 'no_face_enrolled'],
    [{ faceCheckId: undefined }, 'check_error'],
    [{ faceCheck: undefined }, 'check_error'],
    [{ faceCheck: { passed: false } }, 'face_mismatch'],
    [{ faceCheck: { passed: false, reason: 'liveness_failed' as const } }, 'liveness_failed'],
  ])('%o → %s', (override, reason) => {
    expect(decideSetVerification({ ...base, ...override })).toEqual({
      verified: false,
      unverifiedReason: reason,
    })
  })
  it('tracking issue wins over a passed face check', () => {
    expect(decideSetVerification({ ...base, trackingIssue: 'second_person' }).verified).toBe(false)
  })
})

it('a face check already used by another set never verifies again', () => {
  expect(
    decideSetVerification({
      method: 'camera',
      faceConsent: true,
      faceEnrolled: true,
      faceCheckId: 'fc',
      faceCheck: { passed: true },
      faceCheckUsed: true,
    }),
  ).toEqual({ verified: false, unverifiedReason: 'check_reused' })
})
