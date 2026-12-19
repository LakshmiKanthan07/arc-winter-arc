import { expect, test } from 'vitest'
import { combineReason, groupJoinSchema, logSchema, onboardingSchema } from './schemas'

const okLog = { status: 'done', sleep: 7 }

test('log: sleep boundaries 0 and 14 pass, -0.5 / 14.5 / 7.25 fail', () => {
  expect(logSchema.safeParse({ ...okLog, sleep: 0 }).success).toBe(true)
  expect(logSchema.safeParse({ ...okLog, sleep: 14 }).success).toBe(true)
  expect(logSchema.safeParse({ ...okLog, sleep: -0.5 }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, sleep: 14.5 }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, sleep: 7.25 }).success).toBe(false)
})

test('log: status required; reason ≤ 200; no energy or motivation (§6.9)', () => {
  expect(logSchema.safeParse({ ...okLog, status: undefined }).success).toBe(false)
  expect(logSchema.safeParse({ ...okLog, reason: 'x'.repeat(200) }).success).toBe(true)
  expect(logSchema.safeParse({ ...okLog, reason: 'x'.repeat(201) }).success).toBe(false)
  expect(logSchema.parse({ ...okLog, energy: 3 })).not.toHaveProperty('energy')
})

test('onboarding: name required, 30 characters max', () => {
  expect(onboardingSchema.safeParse({ name: 'Asha' }).success).toBe(true)
  expect(onboardingSchema.safeParse({ name: '  ' }).success).toBe(false)
  expect(onboardingSchema.safeParse({ name: 'x'.repeat(31) }).success).toBe(false)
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
  // shortcut: the SessionInput/GoalInput drift checks come back once data-dynamo's §6.9 shared
  // types land (no energy/motivation, Goal.plan); src/lib/plan.test.ts covers the plan limits.
  expect(
    shared.ProfileInput.safeParse({
      name: onboardingSchema.parse({ name: 'Asha' }).name,
      trainingDays: [0, 6],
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
