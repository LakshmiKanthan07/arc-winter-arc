import { expect, test } from 'vitest'
import type { Point } from '../pose/reps'
import { coverMap, drawFlames, flameColors, toBody, type PoseFrame, type Scene } from './flames'

test('coverMap mirrors x and crops like object-cover', () => {
  // A 640×480 frame in a 300×400 box: scaled by height to 533.3 wide, so the sides are cropped.
  const map = coverMap(300, 400, 640, 480)
  expect(map({ x: 0.5, y: 0.5 })).toEqual({ x: 150, y: 200 })
  expect(map({ x: 0.5, y: 0 }).y).toBe(0)
  expect(map({ x: 0, y: 0 }).x).toBeCloseTo(300 + (533.33 - 300) / 2, 1) // frame's left → right edge
  expect(map({ x: 0.6, y: 0 }).x).toBeLessThan(150)
})

test('colour goes from blue to gold', () => {
  const [blue] = flameColors(0.3)
  const [gold] = flameColors(1)
  expect(blue[2]).toBeGreaterThan(blue[0])
  expect(gold[0]).toBeGreaterThan(gold[2])
})

test('colour never jumps: small steps in level give small steps in colour', () => {
  for (let l = 0; l < 1; l += 0.01) {
    const a = flameColors(l).flat()
    const b = flameColors(l + 0.01).flat()
    a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(12))
  }
})

const at = (x: number, y: number): Point => ({ x, y, visibility: 1 })
function pose(visibility = 1): PoseFrame {
  const landmarks = Array.from({ length: 33 }, () => at(0.5, 0.2))
  const set: [number, number, number][] = [
    [11, 0.45, 0.3],
    [12, 0.55, 0.3],
    [23, 0.46, 0.55],
    [24, 0.54, 0.55],
    [25, 0.46, 0.75],
    [26, 0.54, 0.75],
    [27, 0.46, 0.92],
    [28, 0.54, 0.92],
  ]
  for (const [i, x, y] of set) landmarks[i] = { x, y, visibility }
  return { landmarks, videoWidth: 640, videoHeight: 480, at: 0 }
}

test('a body needs shoulders and hips in view', () => {
  expect(toBody(pose(), 300, 400)).not.toBeNull()
  expect(toBody(pose(0.1), 300, 400)).toBeNull()
  expect(toBody({ ...pose(), landmarks: [] }, 300, 400)).toBeNull()
})

/** Records the composite mode of every paint call. */
function recorder() {
  const paints: string[] = []
  let curves = 0
  const state: Record<string, unknown> = {}
  const ctx = new Proxy(state, {
    get: (t, k: string) =>
      k in t
        ? t[k]
        : (...args: unknown[]) => {
            if (k === 'fill' || k === 'stroke') paints.push(String(t.globalCompositeOperation))
            if (k === 'bezierCurveTo') {
              curves++
              expect(args.every(Number.isFinite)).toBe(true)
            }
          },
  }) as unknown as CanvasRenderingContext2D
  return { ctx, paints, curves: () => curves }
}
const scene = (s: Partial<Scene> = {}): Scene => ({
  width: 300,
  height: 400,
  time: 1,
  level: 1,
  burstMs: 400,
  body: toBody(pose(), 300, 400),
  onBody: 1,
  ...s,
})

test('the person is cut out last, so nothing is painted over them', () => {
  for (const onBody of [1, 0.5]) {
    const r = recorder()
    drawFlames(r.ctx, scene({ onBody }))
    const firstCut = r.paints.indexOf('destination-out')
    expect(firstCut).toBeGreaterThan(0)
    expect(r.paints.slice(firstCut).every((m) => m === 'destination-out')).toBe(true)
  }
})

test('no body: flames still draw along the edge; nothing at all at level 0', () => {
  const edge = recorder()
  drawFlames(edge.ctx, scene({ body: null, onBody: 0 }))
  expect(edge.paints.length).toBeGreaterThan(0)
  const none = recorder()
  drawFlames(none.ctx, scene({ level: 0 }))
  expect(none.paints).toEqual([])
})

test('the busiest frame stays within a fixed shape budget', () => {
  const r = recorder()
  drawFlames(r.ctx, scene({ onBody: 0.5 }))
  expect(r.curves() / 3).toBeLessThan(700) // each flame layer is three curves
  expect(r.paints.length).toBeLessThan(90)
})
