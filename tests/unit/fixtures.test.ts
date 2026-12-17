import { describe, expect, it } from 'vitest'
import { EXPECTED_DISTANCE_M, GYM, POSITIONS } from '../fixtures/geolocation'
import { WEATHER_BANDS } from '../fixtures/weather'

// Self-check of the QA fixtures: an independent haversine, so a wrong fixture can't hide a rule bug.
function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h))
}

describe('geolocation fixtures', () => {
  for (const [name, pos] of Object.entries(POSITIONS)) {
    it(`${name} is ${EXPECTED_DISTANCE_M[name as keyof typeof POSITIONS]} m from the gym`, () => {
      const d = haversineM(GYM, { lat: pos.latitude, lng: pos.longitude })
      expect(d).toBeCloseTo(EXPECTED_DISTANCE_M[name as keyof typeof POSITIONS], 1)
    })
  }
})

describe('weather fixtures', () => {
  it('cover every band edge once', () => {
    expect(WEATHER_BANDS.map((b) => b.response.current.apparent_temperature)).toEqual([
      9.9, 10, 14.9, 15, 19.9, 20,
    ])
  })
})
