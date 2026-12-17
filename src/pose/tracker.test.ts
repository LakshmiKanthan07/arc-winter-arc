import { expect, test } from 'vitest'
import type { Point } from './reps'
import { initialTrack, track, type TrackState } from './tracker'

/** A side-on body whose right knee angle is `deg` (hip above knee, ankle rotated). */
function body(deg: number): Point[] {
  const lm: Point[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0 }))
  const rad = (deg * Math.PI) / 180
  lm[24] = { x: 0, y: -1, visibility: 1 } // hip
  lm[26] = { x: 0, y: 0, visibility: 1 } // knee
  lm[28] = { x: Math.sin(rad), y: -Math.cos(rad), visibility: 1 } // ankle
  return lm
}

const run = (frames: [Point[][], number][]) =>
  frames.reduce<TrackState>((s, [poses, t]) => track(s, 'squat', poses, t), initialTrack)

test('counts a squat rep from a single tracked person', () => {
  const s = run([
    [[body(170)], 0],
    [[body(90)], 500],
    [[body(170)], 1000],
  ])
  expect(s.reps).toBe(1)
  expect(s.issue).toBeNull()
})

test('a second person marks the set but counting continues', () => {
  const s = run([
    [[body(170)], 0],
    [[body(170), body(170)], 100],
    [[body(90)], 500],
    [[body(170)], 1000],
  ])
  expect(s.issue).toBe('second_person')
  expect(s.reps).toBe(1)
})

test('tracking lost for over 2 s marks the set; exactly 2 s does not', () => {
  expect(
    run([
      [[body(170)], 0],
      [[], 2000],
    ]).issue,
  ).toBeNull()
  expect(
    run([
      [[body(170)], 0],
      [[], 2001],
    ]).issue,
  ).toBe('tracking_lost')
})

test('no person at the start is not "lost" (nothing tracked yet)', () => {
  expect(
    run([
      [[], 0],
      [[], 5000],
    ]).issue,
  ).toBeNull()
})
