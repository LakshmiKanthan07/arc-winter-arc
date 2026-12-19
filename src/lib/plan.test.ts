import { expect, test } from 'vitest'
import type { SetInput, WorkoutSet } from '../api/types'
import { logRows, nextMonday, parsePlan, planDraft } from './plan'

test('a plan change starts next Monday (a Monday → the one after)', () => {
  expect(nextMonday('2026-12-19')).toBe('2026-12-21') // Sat
  expect(nextMonday('2026-12-20')).toBe('2026-12-21') // Sun
  expect(nextMonday('2026-12-21')).toBe('2026-12-28') // Mon
})

const draft = () => planDraft(null, () => 8)

test('§6.9 limits: weekly ≤ days, 1–3 exercises, sets 1–10, reps 1–100', () => {
  expect(parsePlan(draft())).toMatchObject({
    ok: true,
    value: {
      weeklyGoal: 3,
      trainingDays: [1, 3, 5],
      plan: [{ exercise: 'squat' }, { exercise: 'pushup' }],
    },
  })
  const d = draft()
  const bad = { ...d, weeklyGoal: '4' }
  expect(parsePlan(bad)).toMatchObject({ ok: false, errors: { weeklyGoal: expect.any(String) } })
  const none = { ...d, items: d.items.map((x) => ({ ...x, on: false })) }
  expect(parsePlan(none)).toMatchObject({ ok: false, errors: { plan: expect.any(String) } })
  const at = (sets: string, reps: string) => ({
    ...d,
    items: d.items.map((x, i) => (i === 0 ? { ...x, sets, reps } : x)),
  })
  expect(parsePlan(at('10', '100')).ok).toBe(true)
  expect(parsePlan(at('11', '8'))).toMatchObject({ errors: { 'sets-squat': 'Sets is 1–10' } })
  expect(parsePlan(at('0', '8')).ok).toBe(false)
  expect(parsePlan(at('3', '101'))).toMatchObject({ errors: { 'reps-squat': 'Reps is 1–100' } })
  expect(parsePlan(at('3', '2.5')).ok).toBe(false)
})

test('log rows: recorded sets fill planned rows first, then planned reps; extras after', () => {
  const set = (exercise: SetInput['exercise'], reps: number): SetInput => ({
    exercise,
    reps,
    durationSec: 30,
    restSec: 0,
    corrected: false,
    method: 'camera',
  })
  const saved = { ...set('squat', 11), setId: 's1', sessionId: 'x', verified: true } as WorkoutSet
  const rows = logRows(
    [
      { exercise: 'squat', sets: 3, reps: 12 },
      { exercise: 'pushup', sets: 1, reps: 10 },
    ],
    [saved],
    [set('squat', 12), set('curl', 9)],
  )
  expect(rows.map((r) => `${r.exercise}:${r.kind}`)).toEqual([
    'squat:saved',
    'squat:pending',
    'squat:manual',
    'pushup:manual',
    'curl:pending',
  ])
  expect(rows[2]).toMatchObject({ reps: '12' })
})
