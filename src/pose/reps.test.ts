import { expect, test } from 'vitest'
import { emptyRun, intensity, onRep } from '../fx/run'
import { angle, jointAngle, step, type Phase } from './reps'

test('angle: straight line is 180, right angle is 90', () => {
  expect(angle({ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(180)
  expect(angle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(90)
  expect(angle({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0.01 })).toBeLessThan(1)
})

function count(exercise: 'squat' | 'pushup' | 'curl', degs: number[]) {
  let phase: Phase = 'unknown'
  let reps = 0
  for (const d of degs) {
    const r = step(exercise, phase, d)
    phase = r.phase
    if (r.rep) reps++
  }
  return reps
}

test('squat thresholds: <100 down, >160 up; boundaries do not count', () => {
  expect(count('squat', [170, 95, 165])).toBe(1)
  expect(count('squat', [170, 100, 165])).toBe(0) // 100 is not < 100
  expect(count('squat', [170, 95, 160])).toBe(0) // 160 is not > 160
  expect(count('squat', [170, 95, 120, 98, 165, 90, 170])).toBe(2) // jitter in between is ignored
})

test('must start from up: starting deep does not count a half rep', () => {
  expect(count('squat', [90, 170])).toBe(0)
  expect(count('squat', [90, 170, 90, 170])).toBe(1)
})

test('push-up and curl thresholds', () => {
  expect(count('pushup', [160, 89, 156])).toBe(1)
  expect(count('pushup', [160, 90, 156])).toBe(0)
  expect(count('curl', [155, 49, 151])).toBe(1)
  expect(count('curl', [155, 50, 151])).toBe(0)
})

test('jointAngle picks the more visible side and returns null when hidden', () => {
  const lm = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.1 }))
  expect(jointAngle('squat', lm)).toBeNull()
  lm[24] = { x: 0, y: 0, visibility: 0.9 }
  lm[26] = { x: 0, y: 1, visibility: 0.9 }
  lm[28] = { x: 0, y: 2, visibility: 0.9 }
  expect(jointAngle('squat', lm)).toBeCloseTo(180)
  lm[26] = { x: 0, y: 1, visibility: 0.6 } // a guessed knee is not enough
  expect(jointAngle('squat', lm)).toBeNull()
})

test('fire run: grows under 4 s between reps, resets after a pause, fades', () => {
  let r = onRep(emptyRun, 0)
  r = onRep(r, 3000)
  r = onRep(r, 6999)
  expect(r.length).toBe(3)
  expect(intensity(r, 7000)).toBeCloseTo(0.5)
  expect(intensity(r, 6999 + 4000 + 750)).toBeCloseTo(0.25) // halfway through the fade
  expect(intensity(r, 6999 + 4000 + 1500)).toBe(0)
  r = onRep(r, 6999 + 4000) // exactly 4 s later: run broken
  expect(r.length).toBe(1)
})
