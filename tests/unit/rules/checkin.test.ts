import { describe, expect, it } from 'vitest'
import {
  evaluateCheckIn,
  GYM_RADIUS_M,
  haversineM,
  MAX_ACCURACY_M,
} from '../../../shared/rules/checkin'
import { GYM, POSITIONS } from '../../fixtures/geolocation'

// Spec §6.4 / §13.
const at = (p: { latitude: number; longitude: number }) => ({ lat: p.latitude, lng: p.longitude })

describe('haversineM', () => {
  it('fixture 149 m point is 149 m away', () => {
    expect(haversineM(GYM, at(POSITIONS.inside149m))).toBeCloseTo(149, 1)
  })
  it('fixture 151 m point is 151 m away', () => {
    expect(haversineM(GYM, at(POSITIONS.outside151m))).toBeCloseTo(151, 1)
  })
  it('same point → 0', () => {
    expect(haversineM(GYM, GYM)).toBe(0)
  })
})

describe('evaluateCheckIn', () => {
  const ok = { alreadyCheckedInToday: false }

  it('uses a 150 m radius and a 100 m accuracy limit', () => {
    expect(GYM_RADIUS_M).toBe(150)
    expect(MAX_ACCURACY_M).toBe(100)
  })

  it('149 m, accuracy 20 m → confirmed', () => {
    expect(evaluateCheckIn({ ...ok, distanceM: 149, accuracyM: 20 })).toEqual({ confirmed: true })
  })
  it('150 m (on the edge) → confirmed', () => {
    expect(evaluateCheckIn({ ...ok, distanceM: 150, accuracyM: 20 })).toEqual({ confirmed: true })
  })
  it('151 m → outside_radius', () => {
    expect(evaluateCheckIn({ ...ok, distanceM: 151, accuracyM: 20 })).toEqual({
      confirmed: false,
      reason: 'outside_radius',
    })
  })
  it('accuracy exactly 100 m → low_accuracy (must be better than 100)', () => {
    expect(evaluateCheckIn({ ...ok, distanceM: 0, accuracyM: 100 })).toEqual({
      confirmed: false,
      reason: 'low_accuracy',
    })
  })
  it('accuracy 99 m → confirmed', () => {
    expect(evaluateCheckIn({ ...ok, distanceM: 0, accuracyM: 99 })).toEqual({ confirmed: true })
  })
  it('accuracy 150 m at 151 m → low_accuracy is reported first', () => {
    expect(evaluateCheckIn({ ...ok, distanceM: 151, accuracyM: 150 }).reason).toBe('low_accuracy')
  })
  it('second check-in the same day → already_checked_in_today, even if in range', () => {
    expect(evaluateCheckIn({ alreadyCheckedInToday: true, distanceM: 10, accuracyM: 10 })).toEqual({
      confirmed: false,
      reason: 'already_checked_in_today',
    })
  })
  it('a custom radius is respected', () => {
    expect(evaluateCheckIn({ ...ok, distanceM: 180, accuracyM: 20, radiusM: 200 }).confirmed).toBe(
      true,
    )
  })
})
