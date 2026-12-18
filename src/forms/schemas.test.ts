import { expect, test } from 'vitest'
import { combineReason, groupJoinSchema, logSchema, onboardingSchema } from './schemas'

const okLog = { status: 'done', energy: 3, motivation: 3, sleep: 7 }

test('log: sleep boundaries 0 and 14 pass, -0.5 / 14.5 / 7.25 fail', () => {
  expect(logSchema.safeParse({ ...okLog, sleep: 0 }).success).toBe(true)
  expect(logSchema.safeParse({ ...okLog, sleep: 14 }).success).toBe(true)
  expect(logSchema.safeParse({ ...okLog, sleep: -0.5 }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, sleep: 14.5 }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, sleep: 7.25 }).success).toBe(false)
})

test('log: energy/motivation are integers 1–5; status required; reason ≤ 200', () => {
  expect(logSchema.safeParse({ ...okLog, energy: 0 }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, motivation: 6 }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, energy: 2.5 }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, status: undefined }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, reason: 'x'.repeat(200) }).success).toBe(true)
  expect(logSchema.safeParse({ ...okLog, reason: 'x'.repeat(201) }).success).toBe(false)
})

test('onboarding: weekly goal must fit training days; daily goal 1–30', () => {
  const base = { name: 'Asha', trainingDays: [1, 3], weeklyGoal: 2, dailyGoal: 30 }
  expect(onboardingSchema.safeParse(base).success).toBe(true)
  expect(onboardingSchema.safeParse({ ...base, weeklyGoal: 3 }).success).toBe(false)
  expect(onboardingSchema.safeParse({ ...base, dailyGoal: 31 }).success).toBe(false)
  expect(onboardingSchema.safeParse({ ...base, trainingDays: [] }).success).toBe(false)
  expect(onboardingSchema.safeParse({ ...base, name: '  ' }).success).toBe(false)
})

test('combineReason keeps the preset and caps at 200 chars', () => {
  expect(combineReason(undefined, undefined)).toBeUndefined()
  expect(combineReason('tired', undefined)).toBe('tired')
  expect(combineReason(undefined, 'busy day')).toBe('busy day')
  expect(combineReason('pain_injury', 'knee')).toBe('pain_injury: knee')
  expect(combineReason('other', 'x'.repeat(200))).toHaveLength(200)
})

// Drift guard: the friendly form schemas must never accept what the server's inputs reject.
test('valid form values are valid shared inputs', async () => {
  const shared = await import('../../shared/types')
  const log = logSchema.parse({
    status: 'shorter',
    energy: 1,
    motivation: 5,
    sleep: 14,
    reasonPreset: 'pain_injury',
    reason: 'x'.repeat(200),
  })
  const { reasonPreset, reason, ...rest } = log
  const body = {
    ...rest,
    reason: combineReason(reasonPreset, reason),
    date: '2026-12-18',
    durationSec: 0,
    method: 'manual',
    sets: [],
  }
  expect(shared.SessionInput.safeParse(body).success).toBe(true)
  const ob = onboardingSchema.parse({
    name: 'Asha',
    trainingDays: [0, 6],
    weeklyGoal: 2,
    dailyGoal: 30,
  })
  expect(
    shared.GoalInput.safeParse({
      weeklyGoal: ob.weeklyGoal,
      dailyGoal: ob.dailyGoal,
      trainingDays: ob.trainingDays,
    }).success,
  ).toBe(true)
  expect(
    shared.ProfileInput.safeParse({
      name: ob.name,
      trainingDays: ob.trainingDays,
      timezone: 'Asia/Kolkata',
      locationConsent: false,
      faceConsent: false,
    }).success,
  ).toBe(true)
  const join = groupJoinSchema.parse({ inviteCode: ' wntr26 ', displayName: 'Asha' })
  expect(shared.GroupJoinInput.safeParse(join).success).toBe(true)
  expect(groupJoinSchema.safeParse({ inviteCode: 'WNTR2O', displayName: 'Asha' }).success).toBe(
    false,
  ) // O is a lookalike
})
