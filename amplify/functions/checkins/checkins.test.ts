import { beforeEach, describe, expect, it, vi } from 'vitest'
import { event, memoryRepo, parse, profile } from '../_lib/testing'
import type { Weather } from '../_lib/weather'
import { makeCheckInsHandler } from './checkins'

const GYM = { lat: 13.0827, lng: 80.2707 }
const north = (m: number) => ({ lat: GYM.lat + m / 111_195, lng: GYM.lng })
const COLD_EARLY = new Date('2026-12-17T01:00:00Z') // Thu 06:30 in Kolkata

let repo: ReturnType<typeof memoryRepo>
let weather: ReturnType<typeof vi.fn<(lat: number, lng: number) => Promise<Weather>>>
let n = 0
const make = (now = COLD_EARLY) =>
  makeCheckInsHandler({ repo, weather, newId: (d) => `${d}_${++n}`, now: () => now })

beforeEach(() => {
  repo = memoryRepo()
  repo.profiles.set('u1', profile('u1', { gymLat: GYM.lat, gymLng: GYM.lng }))
  repo.goals.push({
    userId: 'u1',
    effectiveFrom: '2026-12-01',
    weeklyGoal: 2,
    dailyGoal: 3,
    trainingDays: [1, 3, 4],
  })
  weather = vi.fn(async () => ({ ok: true, feelsLikeC: 8, rain: false }) as Weather)
})

const post = (sub: string | undefined, body: unknown, now?: Date) =>
  make(now)(event('POST /checkins', { ...(sub && { sub }), body }))

describe('POST /checkins', () => {
  it('401 without a sub', async () => {
    expect((await post(undefined, { ...north(10), accuracyM: 10 })).statusCode).toBe(401)
  })

  it.each([
    ['lat out of range', { lat: 91, lng: 0, accuracyM: 5 }],
    ['accuracy 0', { ...GYM, accuracyM: 0 }],
    ['client points', { ...GYM, accuracyM: 5, points: 99 }],
    ['client confirmed', { ...GYM, accuracyM: 5, confirmed: true }],
  ])('%s → 400', async (_l, body) => {
    expect((await post('u1', body)).statusCode).toBe(400)
    expect(repo.checkIns).toHaveLength(0)
  })

  it('403 consent_required without location consent; 409 without gym or profile', async () => {
    repo.profiles.set('u1', profile('u1', { gymLat: 1, gymLng: 1, locationConsent: false }))
    expect(parse(await post('u1', { ...GYM, accuracyM: 5 })).error.code).toBe('consent_required')
    repo.profiles.set('u1', profile('u1'))
    expect(parse(await post('u1', { ...GYM, accuracyM: 5 })).error.code).toBe('gym_not_set')
    expect(parse(await post('nobody', { ...GYM, accuracyM: 5 })).error.code).toBe(
      'profile_required',
    )
  })

  it('149 m, cold, before 8 am → confirmed, 30 points; no coordinates stored', async () => {
    const res = await post('u1', { ...north(149), accuracyM: 20 })
    expect(res.statusCode).toBe(201)
    expect(parse(res).checkIn).toMatchObject({
      confirmed: true,
      distanceM: 149,
      date: '2026-12-17',
      points: 30,
      weather: { status: 'ok', feelsLikeC: 8, rain: false },
      breakdown: { base: 10, cold: 15, early: 5, rain: 0, cappedOut: false },
    })
    expect(JSON.stringify(repo.checkIns)).not.toMatch(/lat|lng/)
    expect(weather).toHaveBeenCalledWith(GYM.lat, GYM.lng) // weather at the gym, not the phone
  })

  it('151 m → not confirmed, 0 points, no weather call, still stored', async () => {
    const out = parse(await post('u1', { ...north(151), accuracyM: 20 })).checkIn
    expect(out).toMatchObject({
      confirmed: false,
      notConfirmedReason: 'outside_radius',
      points: 0,
      weather: { status: 'skipped' },
    })
    expect(weather).not.toHaveBeenCalled()
    expect(repo.checkIns).toHaveLength(1)
  })

  it('accuracy 100 m → low_accuracy', async () => {
    expect(parse(await post('u1', { ...GYM, accuracyM: 100 })).checkIn.notConfirmedReason).toBe(
      'low_accuracy',
    )
  })

  it('second confirmed check-in the same day → already_checked_in_today', async () => {
    await post('u1', { ...GYM, accuracyM: 5 })
    const out = parse(await post('u1', { ...GYM, accuracyM: 5 })).checkIn
    expect(out).toMatchObject({
      confirmed: false,
      notConfirmedReason: 'already_checked_in_today',
      points: 0,
    })
  })

  it('weather down → base points (+ early bonus, configurable), weather unknown', async () => {
    weather.mockResolvedValue({ ok: false })
    const out = parse(await post('u1', { ...GYM, accuracyM: 5 })).checkIn
    expect(out).toMatchObject({
      points: 15,
      weather: { status: 'unknown', feelsLikeC: null, rain: null },
    })
  })

  it('weekly cap: weeklyGoal (2) confirmed check-ins earn points, the 3rd earns 0', async () => {
    await post('u1', { ...GYM, accuracyM: 5 }, new Date('2026-12-14T10:00:00Z'))
    await post('u1', { ...GYM, accuracyM: 5 }, new Date('2026-12-15T10:00:00Z'))
    const third = parse(
      await post('u1', { ...GYM, accuracyM: 5 }, new Date('2026-12-16T10:00:00Z')),
    ).checkIn
    expect(third).toMatchObject({ confirmed: true, points: 0, breakdown: { cappedOut: true } })
    // next week resets
    const nextWeek = parse(
      await post('u1', { ...GYM, accuracyM: 5 }, new Date('2026-12-21T10:00:00Z')),
    ).checkIn
    expect(nextWeek.points).toBeGreaterThan(0)
  })

  it('other users’ check-ins never count toward the caller’s day or cap', async () => {
    repo.checkIns.push({
      checkInId: 'x',
      userId: 'u2',
      timestamp: 't',
      localDate: '2026-12-17',
      distanceM: 1,
      accuracyM: 1,
      confirmed: true,
      points: 10,
    })
    expect(parse(await post('u1', { ...GYM, accuracyM: 5 })).checkIn.confirmed).toBe(true)
  })
})
