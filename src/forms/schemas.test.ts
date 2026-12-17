import { expect, test } from 'vitest'
import { combineReason, logSchema, onboardingSchema } from './schemas'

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
