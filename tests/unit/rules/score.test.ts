import { describe, expect, it } from 'vitest'
import { determinationPoints, type ScoreInput } from '../../../shared/rules/score'
import { WEATHER_BANDS } from '../../fixtures/weather'

// Spec §6.5 / §13. Default: 9 am, no rain, weather up, first check-in of a 3-a-week goal.
const base: ScoreInput = {
  feelsLikeC: 25,
  rain: false,
  localHour: 9,
  weatherOk: true,
  confirmedThisWeekBefore: 0,
  weeklyGoal: 3,
}
const pts = (over: Partial<ScoreInput>, opts?: Parameters<typeof determinationPoints>[1]) =>
  determinationPoints({ ...base, ...over }, opts)

describe('determinationPoints — temperature bands (only one bonus applies)', () => {
  for (const band of WEATHER_BANDS) {
    it(`${band.name} → ${band.expectedPoints}`, () => {
      const feelsLikeC = band.response.current.apparent_temperature
      expect(pts({ feelsLikeC }).points).toBe(band.expectedPoints)
    })
  }
})

describe('determinationPoints — 8 am', () => {
  it('07:xx (hour 7) at 20 °C → 15', () => {
    expect(pts({ feelsLikeC: 20, localHour: 7 }).points).toBe(15)
  })
  it('08:00 (hour 8) at 20 °C → 10', () => {
    expect(pts({ feelsLikeC: 20, localHour: 8 }).points).toBe(10)
  })
})

describe('determinationPoints — rain and maximum', () => {
  it('rain at 20 °C → 15', () => {
    expect(pts({ feelsLikeC: 20, rain: true }).points).toBe(15)
  })
  it('9 °C + rain + 7 am → 10 + 15 + 5 + 5 = 35', () => {
    const r = pts({ feelsLikeC: 9, rain: true, localHour: 7 })
    expect(r.points).toBe(35)
    expect(r.breakdown).toMatchObject({ base: 10, cold: 15, early: 5, rain: 5, cappedOut: false })
  })
})

describe('determinationPoints — weather service down', () => {
  it('9 am, weather down → base 10, weather unknown', () => {
    expect(pts({ weatherOk: false, feelsLikeC: null, rain: null })).toMatchObject({
      points: 10,
      weatherUnknown: true,
    })
  })
  it('weather down ignores any stale temperature or rain values', () => {
    expect(pts({ weatherOk: false, feelsLikeC: 2, rain: true }).points).toBe(10)
  })
  it('the 7 am + weather-down choice is isolated in earlyBonusWhenWeatherUnknown', () => {
    const down = { weatherOk: false, feelsLikeC: null, rain: null, localHour: 7 }
    expect(pts(down, { earlyBonusWhenWeatherUnknown: false }).points).toBe(10)
    expect(pts(down, { earlyBonusWhenWeatherUnknown: true }).points).toBe(15)
  })
  // Open question with the human: spec says "award the base 10 points"; default flag gives 15.
  it.todo('weather down at 7 am with default options → OPEN QUESTION: 10 (spec literal) or 15')
})

describe('determinationPoints — weekly cap', () => {
  it('3rd check-in of a 3-a-week goal → full points', () => {
    expect(pts({ feelsLikeC: 9, confirmedThisWeekBefore: 2 }).points).toBe(25)
  })
  it('4th check-in of a 3-a-week goal → 0, capped out', () => {
    const r = pts({ feelsLikeC: 9, confirmedThisWeekBefore: 3 })
    expect(r.points).toBe(0)
    expect(r.breakdown.cappedOut).toBe(true)
  })
})

it('custom bands (a colder city) replace the defaults', () => {
  const delhi = [
    { belowC: 5, bonus: 15 },
    { belowC: 10, bonus: 10 },
  ]
  expect(pts({ feelsLikeC: 4 }, { bands: delhi }).points).toBe(25)
  expect(pts({ feelsLikeC: 12 }, { bands: delhi }).points).toBe(10)
})
