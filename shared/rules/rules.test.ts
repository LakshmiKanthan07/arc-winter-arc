// Boundary tests from spec §13.
import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { evaluateCheckIn, haversineM } from './checkin'
import { computeRisk, type RiskDay } from './risk'
import { determinationPoints, type ScoreInput } from './score'
import { computeStreak } from './streak'
import { pickSuggestion, type SuggestionInput } from './suggestion'

const GYM = { lat: 13.0827, lng: 80.2707 }
/** A point `m` metres north of the gym. */
const north = (m: number) => ({ lat: GYM.lat + m / 111_195, lng: GYM.lng })

describe('check-in', () => {
  it('haversine is ~exact for short distances', () => {
    expect(haversineM(GYM, north(149))).toBeCloseTo(149, 0)
    expect(haversineM(GYM, GYM)).toBe(0)
  })
  it('149 m passes, 151 m fails', () => {
    expect(
      evaluateCheckIn({
        distanceM: haversineM(GYM, north(149)),
        accuracyM: 20,
        alreadyCheckedInToday: false,
      }),
    ).toEqual({ confirmed: true })
    expect(
      evaluateCheckIn({
        distanceM: haversineM(GYM, north(151)),
        accuracyM: 20,
        alreadyCheckedInToday: false,
      }),
    ).toEqual({ confirmed: false, reason: 'outside_radius' })
    expect(
      evaluateCheckIn({ distanceM: 150, accuracyM: 20, alreadyCheckedInToday: false }).confirmed,
    ).toBe(true)
  })
  it('accuracy 100 m or worse fails; 99 passes', () => {
    expect(
      evaluateCheckIn({ distanceM: 10, accuracyM: 100, alreadyCheckedInToday: false }),
    ).toEqual({ confirmed: false, reason: 'low_accuracy' })
    expect(
      evaluateCheckIn({ distanceM: 10, accuracyM: 99, alreadyCheckedInToday: false }).confirmed,
    ).toBe(true)
  })
  it('one confirmed check-in per day', () => {
    expect(evaluateCheckIn({ distanceM: 10, accuracyM: 10, alreadyCheckedInToday: true })).toEqual({
      confirmed: false,
      reason: 'already_checked_in_today',
    })
  })
})

describe('Determination Score', () => {
  const base: ScoreInput = {
    feelsLikeC: 25,
    rain: false,
    localHour: 10,
    weatherOk: true,
    confirmedThisWeekBefore: 0,
    weeklyGoal: 3,
  }
  it.each([
    [25, 10],
    [20, 10],
    [19.9, 15],
    [15, 15],
    [14.9, 20],
    [10, 20],
    [9.9, 25],
    [-5, 25],
  ])('feels like %s °C → %s points', (feelsLikeC, points) => {
    expect(determinationPoints({ ...base, feelsLikeC }).points).toBe(points)
  })
  it('before 8 am +5, at 8 am nothing', () => {
    expect(determinationPoints({ ...base, localHour: 7 }).points).toBe(15)
    expect(determinationPoints({ ...base, localHour: 8 }).points).toBe(10)
  })
  it('rain +5; bonuses stack', () => {
    expect(determinationPoints({ ...base, rain: true }).points).toBe(15)
    expect(determinationPoints({ ...base, feelsLikeC: 5, rain: true, localHour: 6 })).toEqual({
      points: 35,
      weatherUnknown: false,
      breakdown: { base: 10, cold: 15, early: 5, rain: 5, cappedOut: false },
    })
  })
  it('weather down → base 10, weather unknown (no cold/rain bonus)', () => {
    const r = determinationPoints({ ...base, weatherOk: false, feelsLikeC: null, rain: null })
    expect(r).toMatchObject({ points: 10, weatherUnknown: true })
  })
  it('weather down before 8 am: configurable (open spec question)', () => {
    const early = { ...base, weatherOk: false, feelsLikeC: null, rain: null, localHour: 7 }
    expect(determinationPoints(early).points).toBe(15)
    expect(determinationPoints(early, { earlyBonusWhenWeatherUnknown: false }).points).toBe(10)
  })
  it('weekly cap: the check-in after weeklyGoal earns 0', () => {
    expect(determinationPoints({ ...base, confirmedThisWeekBefore: 2 }).points).toBe(10)
    expect(determinationPoints({ ...base, confirmedThisWeekBefore: 3 })).toMatchObject({
      points: 0,
      breakdown: { cappedOut: true },
    })
  })
  it('bands are configurable per city', () => {
    expect(
      determinationPoints({ ...base, feelsLikeC: 22 }, { bands: [{ belowC: 24, bonus: 7 }] })
        .points,
    ).toBe(17)
  })
})

/** Build days from a pattern: P = planned+done, M = planned+missed, R = rest, U = unplanned session. */
const days = (pattern: string, end = '2026-12-16'): RiskDay[] =>
  [...pattern].map((c, i) => ({
    date: addDays(end, i - pattern.length + 1),
    planned: c === 'P' || c === 'M',
    completed: c === 'P' || c === 'U',
  }))

describe('streak', () => {
  it('rest days never break it; a missed planned day resets it', () => {
    expect(computeStreak(days('PRPRRPR'))).toBe(3)
    expect(computeStreak(days('PPMRPP'))).toBe(2)
  })
  it('unplanned sessions neither extend nor break it', () => {
    expect(computeStreak(days('PUPU'))).toBe(2)
    expect(computeStreak(days('MU'))).toBe(0)
  })
  it('today pending neither counts nor breaks', () => {
    expect(
      computeStreak([
        ...days('PP'),
        { date: '2026-12-17', planned: true, completed: false, pending: true },
      ]),
    ).toBe(2)
  })
})

describe('risk', () => {
  /** `planned` planned days: the oldest (planned − done) missed, the latest `done` completed (no trailing misses). */
  const ratio = (done: number, planned: number): RiskDay[] =>
    Array.from({ length: planned }, (_, i) => ({
      date: addDays('2026-01-01', i),
      planned: true,
      completed: i >= planned - done,
    }))
  const input = (d: RiskDay[]) => ({ days: d, historyDays: 30 })

  it('under 14 days of history → insufficient_data', () => {
    expect(computeRisk({ days: days('MMMM'), historyDays: 13 })).toMatchObject({
      level: 'insufficient_data',
      reasons: [],
    })
  })
  it.each([
    [49, 100, 'high'],
    [50, 100, 'moderate'],
    [74, 100, 'moderate'],
    [75, 100, 'low'],
    [6, 14, 'high'],
    [7, 14, 'moderate'],
    [3, 4, 'low'],
  ])('%s of %s planned done → %s', (done, planned, level) => {
    expect(computeRisk(input(ratio(done, planned))).level).toBe(level)
  })
  it('3 planned misses in a row → high even at good completion; 2 → not', () => {
    expect(computeRisk(input(days('PPPPPPPPPPPMMM'))).level).toBe('high')
    expect(computeRisk(input(days('PPPPPPPPPPPPMM'))).level).toBe('low')
    expect(computeRisk(input(days('PPPPPPPPPPMRMRM'))).reasons).toContain(
      '3 planned sessions missed in a row',
    )
  })
  it('rest days never count as misses', () => {
    expect(computeRisk(input(days('PRRRRRRPRRRRRP')))).toMatchObject({ level: 'low', reasons: [] })
  })
  it('motivation down two weeks running → moderate; needs 3 weeks', () => {
    const good = days('PPPPPPPPPPPPPP')
    expect(computeRisk({ ...input(good), weeklyMotivation: [4, 3.5, 3] }).level).toBe('moderate')
    expect(computeRisk({ ...input(good), weeklyMotivation: [4, 3.5, 3.5] }).level).toBe('low')
    expect(computeRisk({ ...input(good), weeklyMotivation: [3.5, 3] }).level).toBe('low')
  })
  it('several triggers → highest level, all reasons listed', () => {
    const r = computeRisk({ ...input(days('PMPMPMPMMM')), weeklyMotivation: [5, 4, 3] })
    expect(r.level).toBe('high')
    expect(r.reasons).toHaveLength(3)
  })
})

describe('suggestion priority', () => {
  const base: SuggestionInput = {
    missedPlannedDates: [],
    lowCompletion: false,
    completedDaysLast14: 6,
    weeklyGoal: 4,
  }
  it('pain/injury overrides everything', () => {
    expect(
      pickSuggestion({
        ...base,
        latestReason: 'pain_injury: knee',
        gapDaysBeforeLatest: 10,
        latestEnergy: 1,
        lowCompletion: true,
      })?.type,
    ).toBe('see_professional')
    expect(pickSuggestion({ ...base, latestReason: 'my shoulder is injured' })?.type).toBe(
      'see_professional',
    )
  })
  it('restart > lighter > shorter > move_day > lower_target', () => {
    const all: SuggestionInput = {
      ...base,
      gapDaysBeforeLatest: 7,
      latestEnergy: 2,
      latestReason: 'no_time',
      missedPlannedDates: ['2026-12-01', '2026-12-08'],
      lowCompletion: true,
    }
    expect(pickSuggestion(all)?.type).toBe('restart_gradually')
    expect(pickSuggestion({ ...all, gapDaysBeforeLatest: 6 })?.type).toBe('lighter_or_rest')
    expect(pickSuggestion({ ...all, gapDaysBeforeLatest: 6, latestEnergy: 3 })?.type).toBe(
      'shorter_workout',
    )
    expect(
      pickSuggestion({ ...all, gapDaysBeforeLatest: 6, latestEnergy: 3, latestReason: 'tired' }),
    ).toMatchObject({ type: 'move_day', weekday: 2 })
    expect(
      pickSuggestion({
        ...all,
        gapDaysBeforeLatest: 6,
        latestEnergy: 3,
        latestReason: undefined,
        missedPlannedDates: [],
      })?.type,
    ).toBe('lower_target')
  })
  it('pain words are word-bounded (QA bug): painting/Spain do not count', () => {
    const r = (latestReason: string) => pickSuggestion({ ...base, latestReason })?.type
    expect(r('no time, was painting the flat')).toBe('shorter_workout')
    expect(r('holiday in Spain')).toBeUndefined()
    expect(r('back pain')).toBe('see_professional')
    expect(r('Painful knee')).toBe('see_professional')
    expect(r('injured wrist')).toBe('see_professional')
  })
  it('move_day only when the other planned weekdays are mostly kept', () => {
    const missed = ['2026-12-01', '2026-12-08'] // Tuesdays
    const kept = ['2026-12-03', '2026-12-04', '2026-12-10', '2026-12-11']
    expect(
      pickSuggestion({ ...base, missedPlannedDates: missed, completedPlannedDates: kept })?.type,
    ).toBe('move_day')
    const allMissed = [...missed, '2026-12-03', '2026-12-04', '2026-12-10']
    expect(
      pickSuggestion({
        ...base,
        missedPlannedDates: allMissed,
        completedPlannedDates: ['2026-12-11'],
        lowCompletion: true,
      })?.type,
    ).toBe('lower_target')
  })
  it('one-weekday plan: move_day still fires (QA bug 3)', () => {
    const one = { ...base, weeklyGoal: 1, lowCompletion: true, completedDaysLast14: 1 }
    expect(
      pickSuggestion({
        ...one,
        missedPlannedDates: ['2026-11-30', '2026-12-14'],
        completedPlannedDates: ['2026-12-07'],
      }),
    ).toMatchObject({ type: 'move_day', weekday: 1 })
  })
  it('sleep under 6 h → lighter_or_rest; exactly 6 h → not', () => {
    expect(pickSuggestion({ ...base, latestSleep: 5.5 })?.type).toBe('lighter_or_rest')
    expect(pickSuggestion({ ...base, latestSleep: 6 })).toBeNull()
  })
  it('lower_target proposes just above actual, below current (demo: 4/week falling to 1 → 2)', () => {
    expect(
      pickSuggestion({ ...base, lowCompletion: true, completedDaysLast14: 2, weeklyGoal: 4 })
        ?.proposedGoal,
    ).toEqual({ weeklyGoal: 2 })
    expect(
      pickSuggestion({ ...base, lowCompletion: true, completedDaysLast14: 0, weeklyGoal: 1 }),
    ).toBeNull()
  })
  it('nothing fires → null', () => {
    expect(pickSuggestion(base)).toBeNull()
  })
})
