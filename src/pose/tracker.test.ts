import { expect, test } from 'vitest'
import type { Exercise } from '../api/types'
import type { Point } from './reps'
import { initialTrack, track, type TrackState } from './tracker'

const rot = (x: number, y: number, deg: number) => {
  const r = (deg * Math.PI) / 180
  return { x: x * Math.cos(r) - y * Math.sin(r), y: x * Math.sin(r) + y * Math.cos(r) }
}

/** A whole person, side-on, everything clearly visible (image y grows downward). */
function person(): Point[] {
  const lm: Point[] = Array.from({ length: 33 }, () => ({ x: 0, y: 0, visibility: 0.1 }))
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28])
    lm[i] = { x: 0, y: 0, visibility: 1 }
  return lm
}

/** Squat with knee angle `deg`: ankle and knee fixed, the hip drops as the knee bends. */
function squat(deg: number): Point[] {
  const lm = person()
  const hip = rot(0, 1, deg) // from the knee, `deg` away from straight down
  for (const side of [0, 1]) {
    lm[27 + side] = { x: 0, y: 2, visibility: 1 }
    lm[25 + side] = { x: 0, y: 1, visibility: 1 }
    lm[23 + side] = { x: hip.x, y: 1 + hip.y, visibility: 1 }
    lm[11 + side] = { x: hip.x, y: hip.y, visibility: 1 } // shoulder one torso above the hip
  }
  return lm
}

/** Curl with elbow angle `deg`; `upperArm` is how far the upper arm is raised from the side. */
function curl(deg: number, upperArm = 0): Point[] {
  const lm = person()
  const u = rot(0, 0.5, -upperArm) // shoulder → elbow
  const f = rot(-u.x, -u.y, deg) // elbow → wrist, `deg` from the upper arm
  for (const side of [0, 1]) {
    lm[11 + side] = { x: 0, y: 0, visibility: 1 }
    lm[23 + side] = { x: 0, y: 1, visibility: 1 }
    lm[13 + side] = { x: u.x, y: u.y, visibility: 1 }
    lm[15 + side] = { x: u.x + f.x, y: u.y + f.y, visibility: 1 }
  }
  return lm
}

/** 30 fps frames from `t`; each entry is held for `n` frames. */
function run(exercise: Exercise, seq: [Point[][], number][], start = initialTrack, t = 0) {
  let s: TrackState = start
  for (const [poses, n] of seq)
    for (let i = 0; i < n; i++) {
      s = track(s, exercise, poses, t)
      t += 33
    }
  return s
}

const squatRep: [Point[][], number][] = [
  [[squat(170)], 15],
  [[squat(90)], 15],
  [[squat(170)], 15],
]

test('counts a normal squat rep from a single tracked person', () => {
  const s = run('squat', squatRep)
  expect(s.reps).toBe(1)
  expect(s.issue).toBeNull()
})

test('counts normal curls', () => {
  const rep: [Point[][], number][] = [
    [[curl(160)], 15],
    [[curl(40)], 15],
  ]
  expect(run('curl', [...rep, ...rep, [[curl(160)], 15]]).reps).toBe(2)
})

test('nobody in frame or low-visibility guesses: 0 reps and an out-of-view flag', () => {
  expect(run('squat', [[[], 100]]).reps).toBe(0)
  const faint = (lm: Point[]) => lm.map((p) => ({ ...p, visibility: 0.6 }))
  const s = run('squat', [
    [[faint(squat(170))], 15],
    [[faint(squat(90))], 15],
    [[faint(squat(170))], 15],
  ])
  expect(s.reps).toBe(0)
  expect(s.outOfView).toBe(true)
})

test('hips out of view (only legs visible) does not count', () => {
  const legsOnly = (lm: Point[]) =>
    lm.map((p, i) => (i === 23 || i === 24 ? { ...p, visibility: 0.2 } : p))
  expect(
    run(
      'squat',
      squatRep.map(([[lm], n]) => [[legsOnly(lm!)], n] as [Point[][], number]),
    ).reps,
  ).toBe(0)
})

test('arm waving (upper arm swinging) counts no curls', () => {
  const wave: [Point[][], number][] = [
    [[curl(160, 90)], 15],
    [[curl(40, 20)], 15],
  ]
  expect(run('curl', [...wave, ...wave, ...wave, [[curl(160, 90)], 15]]).reps).toBe(0)
})

test('one- and two-frame landmark jumps are ignored', () => {
  expect(
    run('squat', [
      [[squat(170)], 15],
      [[squat(90)], 2],
      [[squat(170)], 15],
    ]).reps,
  ).toBe(0)
})

test('a rep faster than 400 ms down to up does not count', () => {
  expect(
    run('squat', [
      [[squat(170)], 15],
      [[squat(90)], 5], // ~165 ms down
      [[squat(170)], 15],
    ]).reps,
  ).toBe(0)
})

test('losing the person mid-rep starts over', () => {
  const s = run('squat', [
    [[squat(170)], 15],
    [[squat(90)], 15],
    [[], 5],
    [[squat(170)], 15],
  ])
  expect(s.reps).toBe(0)
})

test('a second person marks the set but counting continues', () => {
  const s = run('squat', [
    [[squat(170)], 15],
    [[squat(170), squat(170)], 1],
    [[squat(90)], 15],
    [[squat(170)], 15],
  ])
  expect(s.issue).toBe('second_person')
  expect(s.reps).toBe(1)
})

/** Out of view until `ms` after the last sighting, then back for `seq`. */
function gap(s: TrackState, ms: number, seq: [Point[][], number][] = []) {
  const back = s.lastSeenAt! + ms
  return run('squat', seq, track(s, 'squat', [], back), back + 33)
}

test('out of view for over 2 s after the last rep changes nothing, even once back in view', () => {
  const done = run('squat', squatRep)
  expect(gap(done, 10_000)).toMatchObject({ reps: 1, issue: null })
  expect(gap(done, 10_000, [[[squat(170)], 30]])).toMatchObject({ reps: 1, issue: null })
})

test('a rep counted after over 2 s out of view marks the set; exactly 2 s does not', () => {
  const done = run('squat', squatRep)
  expect(gap(done, 2001, squatRep)).toMatchObject({ reps: 2, issue: 'tracking_lost' })
  expect(gap(done, 2000, squatRep)).toMatchObject({ reps: 2, issue: null })
})

test('a gap before the first rep marks the set only once a rep is counted', () => {
  const seen = track(initialTrack, 'squat', [squat(170)], 0)
  expect(gap(seen, 2001).issue).toBeNull()
  expect(gap(seen, 2001, squatRep)).toMatchObject({ reps: 1, issue: 'tracking_lost' })
})

test('a second person marks the set at once, even after the last rep, and the first issue sticks', () => {
  const two: [Point[][], number][] = [[[squat(170), squat(170)], 1]]
  const s = gap(run('squat', squatRep), 2001, two)
  expect(s.issue).toBe('second_person')
  expect(run('squat', squatRep, s, 20_000)).toMatchObject({ reps: 2, issue: 'second_person' })
})

test('no person at the start is not "lost" (nothing tracked yet)', () => {
  const s = track(track(initialTrack, 'squat', [], 0), 'squat', [], 5000)
  expect(s.issue).toBeNull()
})

test('squat: the knee angle changing without the hips dropping (e.g. a leg swing) does not count', () => {
  const legSwing = (deg: number) => {
    const lm = squat(180) // standing hips and shoulders
    const a = rot(0, 1, 180 - deg) // ankle swings, hip stays put
    for (const side of [0, 1]) lm[27 + side] = { x: a.x, y: 1 + a.y, visibility: 1 }
    return lm
  }
  expect(
    run('squat', [
      [[legSwing(170)], 15],
      [[legSwing(90)], 15],
      [[legSwing(170)], 15],
    ]).reps,
  ).toBe(0)
})

test('side-on: the far side at 0.4 still counts; 0.6 on the counted side does not', () => {
  // Counted side is the right (index 1): left landmarks are the far side.
  const sideOn = (lm: Point[], far: number, near = 1) =>
    lm.map((p, i) =>
      [11, 13, 15, 23, 25, 27].includes(i)
        ? { ...p, visibility: far }
        : [12, 14, 16, 24, 26, 28].includes(i)
          ? { ...p, visibility: near }
          : p,
    )
  const seq = (far: number, near = 1) =>
    squatRep.map(([[lm], n]) => [[sideOn(lm!, far, near)], n] as [Point[][], number])
  expect(run('squat', seq(0.4)).reps).toBe(1)
  expect(run('squat', seq(0.2)).reps).toBe(0) // far side missing entirely
  expect(run('squat', seq(0.4, 0.6)).reps).toBe(0)
})
