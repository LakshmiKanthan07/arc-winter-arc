import { describe, expect, it } from 'vitest'
import { ProfileInput as ProfileInputBody, WeightInput } from './types'

const profileBase = {
  name: 'A',
  trainingDays: [1],
  timezone: 'Asia/Kolkata',
  locationConsent: false,
  faceConsent: false,
}
import {
  GoalInput,
  InviteCode,
  ProfileInput,
  SessionInput,
  SleepHours,
  plannedSets,
  StillFrameInput,
} from './types'

const session = {
  date: '2026-12-17',
  status: 'done',
  energy: 3,
  motivation: 4,
  sleep: 7.5,
  durationSec: 1800,
  method: 'manual',
}

describe('shared/types validation (arc-domain §4)', () => {
  it('accepts a valid session and defaults sets to []', () => {
    expect(SessionInput.parse(session).sets).toEqual([])
  })

  it.each([
    ['energy', 0],
    ['energy', 6],
    ['motivation', 2.5],
    ['sleep', 14.5],
    ['sleep', 7.3],
    ['date', '2026-13-01'],
    ['status', 'partial'],
    ['reason', 'x'.repeat(201)],
  ])('rejects %s=%j', (key, value) => {
    expect(SessionInput.safeParse({ ...session, [key]: value }).success).toBe(false)
  })

  it.each(['verified', 'userId', 'points', 'confirmed', 'riskLevel', 'faceId'])(
    'rejects server-owned key %s',
    (key) => {
      expect(SessionInput.safeParse({ ...session, [key]: true }).success).toBe(false)
    },
  )

  it('rejects verified on a set', () => {
    const set = {
      exercise: 'squat',
      reps: 10,
      durationSec: 30,
      restSec: 60,
      corrected: false,
      method: 'camera',
    }
    expect(SessionInput.safeParse({ ...session, sets: [set] }).success).toBe(true)
    expect(SessionInput.safeParse({ ...session, sets: [{ ...set, verified: true }] }).success).toBe(
      false,
    )
    expect(SessionInput.safeParse({ ...session, sets: [{ ...set, reps: 501 }] }).success).toBe(
      false,
    )
  })

  it('sleep boundaries', () => {
    expect(SleepHours.safeParse(0).success).toBe(true)
    expect(SleepHours.safeParse(14).success).toBe(true)
    expect(SleepHours.safeParse(-0.5).success).toBe(false)
  })

  it('weeklyGoal must fit training days', () => {
    expect(
      GoalInput.safeParse({ weeklyGoal: 3, dailyGoal: 4, trainingDays: [1, 3, 5] }).success,
    ).toBe(true)
    expect(
      GoalInput.safeParse({ weeklyGoal: 4, dailyGoal: 4, trainingDays: [1, 3, 5] }).success,
    ).toBe(false)
    expect(GoalInput.safeParse({ weeklyGoal: 1, dailyGoal: 31, trainingDays: [1] }).success).toBe(
      false,
    )
    expect(GoalInput.safeParse({ weeklyGoal: 1, dailyGoal: 1, trainingDays: [1, 1] }).success).toBe(
      false,
    )
  })

  it('timezone must be IANA', () => {
    const p = {
      name: 'A',
      trainingDays: [1],
      timezone: 'Asia/Kolkata',
      locationConsent: false,
      faceConsent: false,
    }
    expect(ProfileInput.safeParse(p).success).toBe(true)
    expect(ProfileInput.safeParse({ ...p, timezone: 'Mars/Base' }).success).toBe(false)
  })

  it('invite codes exclude lookalikes', () => {
    expect(InviteCode.safeParse('AB23CD').success).toBe(true)
    expect(InviteCode.safeParse('AB0OCD').success).toBe(false)
    expect(InviteCode.safeParse('ABCDE').success).toBe(false)
  })

  it('still frame size cap', () => {
    expect(StillFrameInput.safeParse({ imageBase64: 'QUJD' }).success).toBe(true)
    expect(StillFrameInput.safeParse({ imageBase64: 'A'.repeat(1_500_000) }).success).toBe(false)
  })
})

describe('body details (§6.8)', () => {
  const year = new Date().getUTCFullYear()
  it('accepts the spec ranges and one decimal for weight', () => {
    expect(
      ProfileInputBody.parse({
        ...profileBase,
        heightCm: 100,
        weightKg: 72.3,
        birthYear: year - 13,
        fitnessLevel: 'advanced',
      }),
    ).toMatchObject({ weightKg: 72.3 })
    expect(WeightInput.parse({ localDate: '2026-12-19', weightKg: 350 }).weightKg).toBe(350)
    expect(WeightInput.parse({ localDate: '2026-12-19', weightKg: 25 }).weightKg).toBe(25)
  })
  it.each([
    { heightCm: 99 },
    { heightCm: 251 },
    { weightKg: 24.9 },
    { weightKg: 350.1 },
    { weightKg: 72.35 },
    { birthYear: 1924 },
    { birthYear: year - 12 },
    { birthYear: 1999.5 },
    { heightCm: 175.5 },
    { fitnessLevel: 'elite' },
  ])('rejects %o', (bad) => {
    expect(ProfileInputBody.safeParse({ ...profileBase, ...bad }).success).toBe(false)
  })
  it('weight input is strict: no userId or createdAt from the client', () => {
    expect(
      WeightInput.safeParse({ localDate: '2026-12-19', weightKg: 70, userId: 'x' }).success,
    ).toBe(false)
  })
})

describe('weekly plan (§6.9)', () => {
  const plan = [
    { exercise: 'squat', sets: 3, reps: 12 },
    { exercise: 'pushup', sets: 3, reps: 10 },
    { exercise: 'curl', sets: 2, reps: 12 },
  ] as const
  const base = { weeklyGoal: 3, trainingDays: [1, 3, 5] }
  it('accepts a plan without dailyGoal (the server derives it); a sent dailyGoal is tolerated', () => {
    expect(plannedSets([...plan])).toBe(8)
    expect(GoalInput.parse({ ...base, plan }).plan).toHaveLength(3)
    expect(GoalInput.safeParse({ ...base, dailyGoal: 7, plan }).success).toBe(true)
  })
  it('still accepts a pre-§6.9 goal without a plan', () => {
    expect(GoalInput.safeParse({ ...base, dailyGoal: 3 }).success).toBe(true)
  })
  it.each([
    ['neither plan nor dailyGoal', {}],
    ['empty plan', { dailyGoal: 1, plan: [] }],
    ['4 exercises', { dailyGoal: 4, plan: [...plan, { exercise: 'squat', sets: 1, reps: 1 }] }],
    [
      'duplicate exercise',
      {
        dailyGoal: 2,
        plan: [
          { exercise: 'squat', sets: 1, reps: 5 },
          { exercise: 'squat', sets: 1, reps: 5 },
        ],
      },
    ],
    ['sets 0', { dailyGoal: 0, plan: [{ exercise: 'squat', sets: 0, reps: 5 }] }],
    ['sets 11', { dailyGoal: 11, plan: [{ exercise: 'squat', sets: 11, reps: 5 }] }],
    ['reps 0', { dailyGoal: 1, plan: [{ exercise: 'squat', sets: 1, reps: 0 }] }],
    ['reps 101', { dailyGoal: 1, plan: [{ exercise: 'squat', sets: 1, reps: 101 }] }],
    ['unknown exercise', { dailyGoal: 1, plan: [{ exercise: 'lunge', sets: 1, reps: 5 }] }],
  ])('rejects %s', (_name, bad) => {
    expect(GoalInput.safeParse({ ...base, ...bad }).success).toBe(false)
  })
  it('sessions no longer need energy or motivation', () => {
    const { energy: _e, motivation: _m, ...rest } = session
    expect(SessionInput.safeParse(rest).success).toBe(true)
  })
})
