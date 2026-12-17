import { describe, expect, it } from 'vitest'
import {
  GoalInput,
  InviteCode,
  ProfileInput,
  SessionInput,
  SleepHours,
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
