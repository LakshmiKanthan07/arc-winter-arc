// Mocked positions for check-in tests (spec §6.4, §13). Sample data, not a real gym.
// Points are offset due north of the gym; 1° latitude = 6_371_000 m × π/180 on the haversine sphere.
const M_PER_DEG_LAT = (6_371_000 * Math.PI) / 180

export const GYM = { lat: 13.0827, lng: 80.2707 } as const

const north = (metres: number) => ({ lat: GYM.lat + metres / M_PER_DEG_LAT, lng: GYM.lng })

export interface MockPosition {
  latitude: number
  longitude: number
  accuracy: number
}

const at = (metres: number, accuracy: number): MockPosition => {
  const p = north(metres)
  return { latitude: p.lat, longitude: p.lng, accuracy }
}

export const POSITIONS = {
  /** 149 m, good accuracy → confirmed */
  inside149m: at(149, 20),
  /** 151 m, good accuracy → not confirmed: outside_radius */
  outside151m: at(151, 20),
  /** At the gym but accuracy exactly 100 m → not confirmed: low_accuracy (needs < 100) */
  lowAccuracy100m: at(0, 100),
  /** At the gym, accuracy 99 m → confirmed */
  accuracy99m: at(0, 99),
} as const

/** Expected distances (m) for the positions above, for assertions. */
export const EXPECTED_DISTANCE_M = {
  inside149m: 149,
  outside151m: 151,
  lowAccuracy100m: 0,
  accuracy99m: 0,
} as const
