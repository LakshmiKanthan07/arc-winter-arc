import { expect, test } from 'vitest'
import { emptyRun, FADE_MS, intensity, onRep, RUN_GAP_MS } from './run'

const reps = (n: number, gapMs = 1000) => {
  let r = emptyRun
  for (let i = 0; i < n; i++) r = onRep(r, i * gapMs)
  return r
}

test('fire grows with an unbroken run and resets after a 4 s gap', () => {
  expect(intensity(emptyRun, 0)).toBe(0)
  expect(intensity(reps(1), 0)).toBeCloseTo(0.3)
  expect(intensity(reps(5), 4000)).toBeCloseTo(0.7)
  expect(onRep(reps(3), 2000 + RUN_GAP_MS).length).toBe(1)
})

test('a low target reaches full fire on its last rep', () => {
  const r = reps(3)
  expect(intensity(reps(2), 1000, 3)).toBeLessThan(1)
  expect(intensity(r, 2000, 3)).toBeCloseTo(1)
})

test('fire fades to zero after the pause', () => {
  const r = reps(3)
  expect(intensity(r, 2000 + RUN_GAP_MS + FADE_MS)).toBe(0)
})
