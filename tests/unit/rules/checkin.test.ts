import { describe, it } from 'vitest'

// Spec §6.4 / §13. Waits on shared/rules/checkin.ts (backend-api, Day 2):
// haversineM(a, b), evaluateCheckIn({ distanceM, accuracyM, alreadyCheckedInToday }) => { confirmed, reason? }
// GYM_RADIUS_M = 150, MAX_ACCURACY_M = 100. Positions: tests/fixtures/geolocation.ts.
describe('haversineM', () => {
  it.todo('GYM → POSITIONS.inside149m ≈ 149 m (±0.5)')
  it.todo('GYM → POSITIONS.outside151m ≈ 151 m (±0.5)')
  it.todo('same point → 0')
})

describe('evaluateCheckIn', () => {
  it.todo('149 m, accuracy 20 m → confirmed')
  it.todo('150 m, accuracy 20 m → confirmed (≤ radius)')
  it.todo('151 m, accuracy 20 m → not confirmed, reason outside_radius')
  it.todo('0 m, accuracy 100 m → not confirmed, reason low_accuracy (needs < 100)')
  it.todo('0 m, accuracy 99 m → confirmed')
  it.todo('0 m, accuracy 150 m → not confirmed, reason low_accuracy')
  it.todo(
    'already confirmed today → not confirmed, reason already_checked_in_today (checked first)',
  )
})
