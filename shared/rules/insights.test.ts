import { describe, expect, it } from 'vitest'
import type { CheckIn, Goal, Session } from '../types'
import { addDays, weekdayOf } from './dates'
import { summarise, type SummaryInput } from './insights'
import { pickSuggestion } from './suggestion'

const TODAY = '2026-12-17' // Thursday
const goal = (
  effectiveFrom: string,
  trainingDays: number[],
  weeklyGoal = trainingDays.length,
): Goal => ({
  userId: 'u1',
  effectiveFrom,
  weeklyGoal,
  dailyGoal: 3,
  trainingDays,
})
const session = (date: string, extra: Partial<Session> = {}): Session => ({
  sessionId: date,
  userId: 'u1',
  date,
  status: 'done',
  energy: 4,
  motivation: 4,
  sleep: 8,
  durationSec: 1800,
  method: 'manual',
  livenessPassed: false,
  sets: [],
  ...extra,
})
const base = (extra: Partial<SummaryInput> = {}): SummaryInput => ({
  today: TODAY,
  startDate: '2026-10-01',
  goals: [goal('2026-10-01', [1, 2, 4, 5])],
  fallbackTrainingDays: [1, 2, 4, 5],
  sessions: [],
  checkIns: [],
  ...extra,
})
/** Sessions on every planned day (Mon/Tue/Thu/Fri) from `from` up to (not incl.) `to`. */
const every = (from: string, to: string, days = [1, 2, 4, 5]) => {
  const out: Session[] = []
  for (let d = from; d < to; d = addDays(d, 1))
    if (days.includes(weekdayOf(d))) out.push(session(d))
  return out
}

describe('summarise', () => {
  it('week outcomes: completed / missed / rest / pending (today and future)', () => {
    const s = summarise(base({ sessions: [session('2026-12-14')] }))
    expect(s.week).toEqual([
      { date: '2026-12-14', outcome: 'completed' },
      { date: '2026-12-15', outcome: 'missed' },
      { date: '2026-12-16', outcome: 'rest' },
      { date: '2026-12-17', outcome: 'pending' },
      { date: '2026-12-18', outcome: 'pending' },
      { date: '2026-12-19', outcome: 'rest' },
      { date: '2026-12-20', outcome: 'rest' },
    ])
  })

  it('a skipped session on a planned day is a miss; a skipped unplanned day stays rest', () => {
    const s = summarise(
      base({
        sessions: [
          session('2026-12-15', { status: 'skipped' }),
          session('2026-12-16', { status: 'skipped' }),
        ],
      }),
    )
    expect(s.week[1]!.outcome).toBe('missed')
    expect(s.week[2]!.outcome).toBe('rest')
  })

  describe('unplanned-day sessions (spec §6.3: add to totals, never extend or break the streak)', () => {
    // Plan Mon/Tue/Thu/Fri; Wed 12-16 is unplanned. Mon + Tue done this week.
    const planned = [session('2026-12-14'), session('2026-12-15')]
    const without = summarise(
      base({ sessions: [...every('2026-11-02', '2026-12-14'), ...planned] }),
    )
    const withExtra = (status: Session['status']) =>
      summarise(
        base({
          sessions: [
            ...every('2026-11-02', '2026-12-14'),
            ...planned,
            session('2026-12-16', { status }),
          ],
        }),
      )
    const done = (s: ReturnType<typeof summarise>) =>
      s.week.filter((d) => d.outcome === 'completed').length

    it.each(['done', 'shorter'] as const)(
      '%s on an unplanned day counts in the week total',
      (st) => {
        expect(done(without)).toBe(2)
        expect(withExtra(st).week[2]).toEqual({ date: '2026-12-16', outcome: 'completed' })
        expect(done(withExtra(st))).toBe(3)
      },
    )
    it('skipped on an unplanned day does not count', () => {
      expect(withExtra('skipped').week[2]!.outcome).toBe('rest')
      expect(done(withExtra('skipped'))).toBe(2)
    })
    it('streak, planned completion %, risk and leaderboard consistency are unchanged', () => {
      const s = withExtra('done')
      expect(s.streak).toEqual(without.streak)
      expect(s.risk).toEqual(without.risk)
      expect(s.consistencyPct).toBe(without.consistencyPct)
    })
    it('progress planned days and the suggestion inputs stay planned-only', () => {
      const s = withExtra('done')
      expect(s.progress.at(-1)!.plannedDays).toBe(without.progress.at(-1)!.plannedDays)
      expect(s.suggestionInput.completedPlannedDates).toEqual(
        without.suggestionInput.completedPlannedDates,
      )
    })
    it('the Determination weekly cap is unchanged', () => {
      expect(withExtra('done').determination.weeklyCap).toBe(without.determination.weeklyCap)
    })
  })

  it('consistent user: low risk, streak counts planned days only, no suggestion', () => {
    const s = summarise(base({ sessions: every('2026-10-01', TODAY) }))
    expect(s.risk.level).toBe('low')
    expect(s.streak).toBeGreaterThan(20)
    expect(s.consistencyPct).toBe(100)
    expect(pickSuggestion(s.suggestionInput)).toBeNull()
  })

  it('demo (spec §14): 4 sessions/week falls to 1 → high risk with reasons → lower target to 2', () => {
    const sessions = [...every('2026-10-01', '2026-12-03'), session('2026-12-08')]
    const s = summarise(base({ sessions }))
    expect(s.risk.level).toBe('high')
    expect(s.risk.reasons.length).toBeGreaterThan(0)
    expect(s.streak).toBe(0)
    const pick = pickSuggestion(s.suggestionInput) // misses everything → target, not one day
    expect(pick).toMatchObject({ type: 'lower_target', proposedGoal: { weeklyGoal: 2 } })
  })

  it('a new goal applies from its day on and never rewrites past days', () => {
    // Until 12-14 the plan was Mon/Tue/Thu/Fri; from 12-15 only Thursday.
    const goals = [goal('2026-10-01', [1, 2, 4, 5]), goal('2026-12-15', [4], 1)]
    const s = summarise(base({ goals, sessions: [] }))
    expect(s.week[0]!.outcome).toBe('missed') // Mon 12-14, old goal
    expect(s.week[1]!.outcome).toBe('rest') // Tue 12-15, new goal
    expect(summarise(base({ goals: [goal('2026-10-01', [1, 2, 4, 5])] })).week[1]!.outcome).toBe(
      'missed',
    )
  })

  it('under 14 days of history → insufficient_data, no lower_target', () => {
    const s = summarise(
      base({ startDate: '2026-12-10', goals: [goal('2026-12-10', [1, 2, 4, 5])] }),
    )
    expect(s.risk.level).toBe('insufficient_data')
    expect(s.suggestionInput.lowCompletion).toBe(false)
  })

  it('first session after ≥ 7 days off → restart gradually', () => {
    const s = summarise(base({ sessions: [...every('2026-10-01', '2026-12-04'), session(TODAY)] }))
    expect(s.suggestionInput.gapDaysBeforeLatest).toBe(13) // 12-04 … 12-16 off
    expect(pickSuggestion(s.suggestionInput)?.type).toBe('restart_gradually')
  })

  it('Determination: week totals; leaderboard points only on days with a verified set', () => {
    const ci = (localDate: string, points: number, confirmed = true): CheckIn => ({
      checkInId: localDate,
      userId: 'u1',
      timestamp: 't',
      localDate,
      distanceM: 5,
      accuracyM: 5,
      confirmed,
      points,
    })
    const verifiedSet = {
      setId: 's',
      sessionId: 'x',
      exercise: 'squat' as const,
      reps: 10,
      durationSec: 30,
      restSec: 0,
      corrected: false,
      method: 'camera' as const,
      verified: true,
    }
    const s = summarise(
      base({
        sessions: [session('2026-12-14', { sets: [verifiedSet] }), session('2026-12-15')],
        checkIns: [
          ci('2026-12-14', 25),
          ci('2026-12-15', 20),
          ci('2026-12-16', 0, false),
          ci('2026-12-07', 30),
        ],
      }),
    )
    expect(s.determination).toEqual({
      weekPoints: 45,
      weekVerifiedPoints: 25,
      weeklyCap: 4,
      checkInsCounted: 2,
    })
  })

  it('progress: 6 weeks oldest first with reps and best set', () => {
    const set = (reps: number) => ({
      setId: `${reps}`,
      sessionId: 'x',
      exercise: 'squat' as const,
      reps,
      durationSec: 30,
      restSec: 0,
      corrected: false,
      method: 'manual' as const,
      verified: false,
    })
    const s = summarise(base({ sessions: [session('2026-12-14', { sets: [set(10), set(15)] })] }))
    expect(s.progress).toHaveLength(6)
    expect(s.progress[0]!.weekStart).toBe('2026-11-09')
    expect(s.progress[5]).toMatchObject({
      weekStart: '2026-12-14',
      reps: 25,
      bestSet: { exercise: 'squat', reps: 15 },
      completedDays: 1,
      plannedDays: 2,
    })
  })
})

describe('§6.9: a pending plan never affects the current week', () => {
  // Current plan Mon/Tue/Thu/Fri, 4 a week; plan edited mid-week to Mon/Wed, 2 a week, from Mon 12-21.
  const goals = [goal('2026-10-01', [1, 2, 4, 5]), goal('2026-12-21', [1, 3], 2)]
  const sessions = every('2026-10-01', '2026-12-21')

  it('Sunday 12-20 (last day of the week): old plan for cap, week, risk and suggestion inputs', () => {
    const s = summarise(base({ today: '2026-12-20', goals, sessions }))
    expect(s.determination.weeklyCap).toBe(4)
    expect(s.suggestionInput.weeklyGoal).toBe(4)
    expect(s.goalToday?.effectiveFrom).toBe('2026-10-01')
    expect(s.week.filter((d) => d.outcome === 'completed').map((d) => d.date)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-17',
      '2026-12-18',
    ])
    expect(s.week.find((d) => d.date === '2026-12-16')!.outcome).toBe('rest') // Wed not planned yet
    expect(s.risk.level).toBe('low')
  })

  it('Monday 12-21: the new plan applies from that day', () => {
    const s = summarise(base({ today: '2026-12-21', goals, sessions }))
    expect(s.determination.weeklyCap).toBe(2)
    expect(s.goalToday?.effectiveFrom).toBe('2026-12-21')
    expect(s.week.find((d) => d.date === '2026-12-23')!.outcome).toBe('pending') // Wed now planned
    expect(s.week.find((d) => d.date === '2026-12-22')!.outcome).toBe('rest') // Tue dropped
  })
})
