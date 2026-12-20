import { describe, expect, it } from 'vitest'
import { decideSetVerification } from './verification'

describe('decideSetVerification', () => {
  it('verifies a camera set with no tracking issue', () => {
    expect(decideSetVerification({})).toEqual({ verified: true })
  })
  it.each(['second_person', 'tracking_lost'] as const)('%s → unverified with that reason', (r) => {
    expect(decideSetVerification({ trackingIssue: r })).toEqual({
      verified: false,
      unverifiedReason: r,
    })
  })
})
