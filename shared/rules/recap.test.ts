import { describe, expect, it } from 'vitest'
import type { CheckIn, Session, WorkoutSet } from '../types'
import { addDays } from './dates'
import type { SummaryInput } from './insights'
import { seasonRecap } from './recap'

// 2026-11-02 is a Monday. Planned Mon/Wed/Fri.
const MON = '2026-11-02'
const MWF = [1, 3, 5]

const set = (reps: number, verified = false): WorkoutSet => ({
  setId: `s${reps}`,
  sessionId: 'x',
  exercise: 'squat',
  reps,
  durationSec: 30,
  restSec: 0,
  corrected: false,
  method: 'camera',
  verified,
})
const session = (date: string, extra: Partial<Session> = {}): Session => ({
  sessionId: date,
  userId: 'u1',
  date,
  status: 'done',
  energy: 3,
  motivation: 3,
  sleep: 7,
  durationSec: 600,
  method: 'manual',
  livenessPassed: false,
  sets: [],
  ...extra,
})
const checkIn = (localDate: string, extra: Partial<CheckIn> = {}): CheckIn => ({
  checkInId: localDate,
  userId: 'u1',
  timestamp: `${localDate}T06:00:00.000Z`,
  localDate,
  distanceM: 20,
  accuracyM: 10,
  confirmed: true,
  points: 10,
  ...extra,
})
/** Every M/W/F from `from` through `to`. */
const mwf = (from: string, to: string) => {
  const out: string[] = []
  for (let d = from; d <= to; d = addDays(d, 1))
    if (MWF.includes(new Date(`${d}T12:00:00Z`).getUTCDay())) out.push(d)
  return out
}
const recap = (today: string, sessions: Session[], checkIns: CheckIn[] = []) =>
  seasonRecap({
    today,
    startDate: MON,
    goals: [],
    fallbackTrainingDays: MWF,
    sessions,
    checkIns,
  } satisfies SummaryInput)
const badge = (r: ReturnType<typeof recap>, id: string) =>
  r.badges.find((b) => b.id === id)!.earnedOn

describe('seasonRecap totals', () => {
  it('a new user: zeros, no consistency yet, every badge locked', () => {
    const r = recap(MON, [])
    expect(r).toMatchObject({ days: 1, sessions: 0, plannedDays: 0, consistencyPct: null })
    expect(r.bestStreak).toBe(0)
    expect(r.badges.every((b) => b.earnedOn === null)).toBe(true)
    expect(r.badges.map((b) => b.id)).toHaveLength(5)
  })

  it('done and shorter count, skipped does not; an unplanned-day session adds to sessions only', () => {
    const r = recap('2026-11-08', [
      session('2026-11-02', { sets: [set(12), set(20, true)] }),
      session('2026-11-04', { status: 'shorter', durationSec: 300 }),
      session('2026-11-06', { status: 'skipped' }),
      session('2026-11-07'), // Saturday, unplanned
    ])
    expect(r.sessions).toBe(3)
    expect(r.minutes).toBe(25)
    expect(r.plannedDays).toBe(3)
    expect(r.completedPlannedDays).toBe(2)
    expect(r.consistencyPct).toBe(66.7)
    expect(r.reps).toBe(32)
    expect(r.verifiedSets).toBe(1)
    expect(r.bestSet).toEqual({ exercise: 'squat', reps: 20 })
  })

  it('leaves out private fields (safe to share)', () => {
    const r = recap('2026-11-08', [session('2026-11-02', { reason: 'pain' })])
    for (const k of ['risk', 'reasons', 'reason', 'sleep', 'motivation', 'energy'])
      expect(Object.keys(r)).not.toContain(k)
  })
})

describe('seasonRecap streaks and comeback', () => {
  // Mon 2 … Fri 13: complete 2,4,6,9 · miss 11 · complete 13,16
  const done = ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-09', '2026-11-13', '2026-11-16']

  it('best streak survives a miss; current streak restarts; comeback = first completion after a miss', () => {
    const r = recap(
      '2026-11-17',
      done.map((d) => session(d)),
    )
    expect(r.bestStreak).toBe(4)
    expect(r.currentStreak).toBe(2)
    expect(badge(r, 'comeback')).toBe('2026-11-13')
  })

  it('today (pending) neither counts nor breaks', () => {
    expect(
      recap(
        '2026-11-18',
        done.map((d) => session(d)),
      ).currentStreak,
    ).toBe(2) // Wed 18, no log yet
  })

  it('no miss yet → no comeback badge', () => {
    expect(
      badge(
        recap(
          '2026-11-07',
          done.slice(0, 3).map((d) => session(d)),
        ),
        'comeback',
      ),
    ).toBeNull()
  })
})

describe('four_week_streak badge', () => {
  const fourWeeks = mwf(MON, '2026-11-29') // Mon 2 → Sun 29 = 4 full weeks

  it('4 finished weeks with no missed planned day → earned on the 4th Sunday', () => {
    expect(
      badge(
        recap(
          '2026-11-30',
          fourWeeks.map((d) => session(d)),
        ),
        'four_week_streak',
      ),
    ).toBe('2026-11-29')
  })

  it('the 4th week must be over (Sunday before today)', () => {
    expect(
      badge(
        recap(
          '2026-11-29',
          fourWeeks.map((d) => session(d)),
        ),
        'four_week_streak',
      ),
    ).toBeNull()
  })

  it('one missed planned day resets the run', () => {
    const missOne = fourWeeks.filter((d) => d !== '2026-11-18')
    expect(
      badge(
        recap(
          '2026-11-30',
          missOne.map((d) => session(d)),
        ),
        'four_week_streak',
      ),
    ).toBeNull()
  })
})

describe('check-in badges and the coldest day', () => {
  it('cold badge needs a confirmed check-in strictly below 10 °C; coldest picks the minimum', () => {
    const r = recap(
      '2026-11-10',
      [],
      [
        checkIn('2026-11-02', { feelsLikeC: 10 }),
        checkIn('2026-11-03', { feelsLikeC: -4, confirmed: false, points: 0 }),
        checkIn('2026-11-04', { feelsLikeC: 9.9, points: 25 }),
        checkIn('2026-11-06', { feelsLikeC: 3, points: 25 }),
        checkIn('2026-11-09'), // weather unknown
      ],
    )
    expect(badge(r, 'first_cold_checkin')).toBe('2026-11-04')
    expect(r.coldestCheckIn).toEqual({ date: '2026-11-06', feelsLikeC: 3 })
    expect(r.checkIns).toBe(4)
    expect(r.determinationPoints).toBe(70)
  })

  it('no weather on any check-in → coldest is null', () => {
    expect(recap('2026-11-03', [], [checkIn('2026-11-02')]).coldestCheckIn).toBeNull()
  })

  it('first_session and first_verified_set dates', () => {
    const r = recap('2026-11-10', [
      session('2026-11-02', { sets: [set(10)] }),
      session('2026-11-06', { sets: [set(10, true)] }),
    ])
    expect(badge(r, 'first_session')).toBe('2026-11-02')
    expect(badge(r, 'first_verified_set')).toBe('2026-11-06')
  })
})
