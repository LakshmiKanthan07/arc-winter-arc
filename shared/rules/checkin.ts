// Gym check-in (spec §6.4): haversine distance + accuracy, one confirmed check-in per local day.
import { GYM_RADIUS_M } from '../types'

export { GYM_RADIUS_M }
/** Accuracy must be strictly better than this. */
export const MAX_ACCURACY_M = 100

const EARTH_RADIUS_M = 6_371_000
const rad = (deg: number) => (deg * Math.PI) / 180

export const haversineM = (
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number => {
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

export type CheckInRejectReason = 'outside_radius' | 'low_accuracy' | 'already_checked_in_today'

export const evaluateCheckIn = (c: {
  distanceM: number
  accuracyM: number
  alreadyCheckedInToday: boolean
  radiusM?: number
}): { confirmed: boolean; reason?: CheckInRejectReason } => {
  if (c.alreadyCheckedInToday) return { confirmed: false, reason: 'already_checked_in_today' }
  if (c.accuracyM >= MAX_ACCURACY_M) return { confirmed: false, reason: 'low_accuracy' }
  if (c.distanceM > (c.radiusM ?? GYM_RADIUS_M))
    return { confirmed: false, reason: 'outside_radius' }
  return { confirmed: true }
}
