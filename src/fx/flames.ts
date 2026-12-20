import type { Point } from '../pose/reps'

// Cel-shaded flames for the rep animation (F12). Everything is a function of time, level and pose,
// so there is no particle state: the shape counts below are the caps.

type XY = { x: number; y: number }
type RGB = [number, number, number]

/** The newest pose, with the camera frame size it was found in. */
export interface PoseFrame {
  landmarks: Point[]
  videoWidth: number
  videoHeight: number
  at: number
}

const BODY_TONGUES = 40
const CROWN_TONGUES = 9
const EDGE_TONGUES = 26
const BURST_TONGUES = 16
const EMBERS = 26
const DUST = 10
export const BURST_MS = 1800

const TAU = Math.PI * 2
const clamp01 = (n: number) => Math.max(0, Math.min(1, n))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (a: number, b: number, n: number) => {
  const t = clamp01((n - a) / (b - a))
  return t * t * (3 - 2 * t)
}
/** Fixed pseudo-random 0–1 per index, so each flame keeps its own place and timing. */
const rnd = (i: number) => {
  const n = Math.sin(i * 127.1 + 11.7) * 43758.5453
  return n - Math.floor(n)
}
const frac = (n: number) => n - Math.floor(n)

/** Landmark (0–1 of the camera frame) → canvas pixel, for a mirrored `object-cover` video. */
export function coverMap(w: number, h: number, videoW: number, videoH: number) {
  const scale = Math.max(w / videoW, h / videoH)
  const dw = videoW * scale
  const dh = videoH * scale
  return (p: Point): XY => ({ x: w - ((w - dw) / 2 + p.x * dw), y: (h - dh) / 2 + p.y * dh })
}

// Outer edge, middle, core. Going through peach keeps the blend from blue to gold from turning grey.
const PALETTE: [RGB, RGB, RGB][] = [
  [
    [28, 78, 216],
    [64, 170, 255],
    [236, 250, 255],
  ],
  [
    [222, 96, 92],
    [255, 182, 138],
    [255, 244, 226],
  ],
  [
    [226, 84, 14],
    [255, 180, 36],
    [255, 249, 206],
  ],
]

/** Edge, middle and core colours: blue for early reps, gold near the target. */
export function flameColors(level: number): [RGB, RGB, RGB] {
  const t = clamp01((level - 0.35) / 0.5) * 2
  const i = Math.min(1, Math.floor(t))
  const from = PALETTE[i]!
  const to = PALETTE[i + 1]!
  return [0, 1, 2].map((k) =>
    [0, 1, 2].map((c) => Math.round(mix(from[k]![c]!, to[k]![c]!, t - i))),
  ) as [RGB, RGB, RGB]
}

interface Body {
  p: XY[]
  /** Shoulder–hip length: the unit every size is measured in. */
  unit: number
  head: XY
  headR: number
  feet: XY
}

/** Body points in canvas pixels, or null when shoulders and hips aren't clearly seen. */
export function toBody(pose: PoseFrame, w: number, h: number): Body | null {
  const lm = pose.landmarks
  const seen = (i: number) => (lm[i]?.visibility ?? (lm[i] ? 1 : 0)) >= 0.3
  if (lm.length < 33 || !(seen(11) || seen(12)) || !(seen(23) || seen(24))) return null
  const p = lm.map(coverMap(w, h, pose.videoWidth, pose.videoHeight))
  const mid = (a: number, b: number) => ({
    x: (p[a]!.x + p[b]!.x) / 2,
    y: (p[a]!.y + p[b]!.y) / 2,
  })
  const shoulders = mid(11, 12)
  const hips = mid(23, 24)
  const unit = Math.hypot(shoulders.x - hips.x, shoulders.y - hips.y)
  if (unit < 12) return null
  return { p, unit, head: mid(7, 8), headR: unit * 0.3, feet: mid(27, 28) }
}

interface Tongue {
  x: number
  y: number
  w: number
  h: number
  /** Lean from straight up, in radians. */
  lean: number
  curl: number
}

/** One pointed, curling flame. All tongues wind the same way, so overlaps merge into one shape. */
function tonguePath(ctx: CanvasRenderingContext2D, f: Tongue, k: number) {
  const w = f.w * k
  const h = f.h * (k > 1 ? k : 0.25 + 0.75 * k)
  const sin = Math.sin(f.lean)
  const cos = Math.cos(f.lean)
  const at = (a: number, b: number): [number, number] => [
    f.x + cos * a * w + sin * b * h,
    f.y + sin * a * w - cos * b * h,
  ]
  const c = f.curl
  ctx.moveTo(...at(-0.5, 0))
  ctx.bezierCurveTo(...at(-0.9, 0.32), ...at(-0.1 - c * 0.9, 0.55), ...at(c, 1))
  ctx.bezierCurveTo(...at(0.28 - c * 0.5, 0.74), ...at(0.85, 0.4), ...at(0.5, 0))
  ctx.bezierCurveTo(...at(0.4, -0.16), ...at(-0.4, -0.16), ...at(-0.5, 0))
}

const LAYERS = [1.2, 1, 0.66, 0.32]

/** Flat layers, outside in: soft halo, dark edge, middle, pale core. One fill each. */
function fillTongues(ctx: CanvasRenderingContext2D, tongues: Tongue[], level: number) {
  const [edge, middle, core] = flameColors(level)
  const fills: [RGB, number][] = [
    [edge, 0.22],
    [edge, 0.95],
    [middle, 1],
    [core, 1],
  ]
  LAYERS.forEach((k, i) => {
    const [[r, g, b], a] = fills[i]!
    ctx.fillStyle = `rgba(${r},${g},${b},${a})`
    ctx.beginPath()
    for (const f of tongues) tonguePath(ctx, f, k)
    ctx.fill()
  })
}

/** Point `u` (0–1) along a line of points, with the direction of travel there. */
function along(line: XY[], u: number) {
  const s = clamp01(u) * (line.length - 1)
  const i = Math.min(line.length - 2, Math.floor(s))
  const a = line[i]!
  const b = line[i + 1]!
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1
  return {
    x: mix(a.x, b.x, s - i),
    y: mix(a.y, b.y, s - i),
    dx: (b.x - a.x) / len,
    dy: (b.y - a.y) / len,
  }
}

/** A flame's life: rises from nothing, licks up, shrinks away. 0 at both ends, so it never pops. */
const swell = (life: number) => Math.sin(Math.PI * life) ** 0.7

function bodyTongues(b: Body, t: number, level: number, burst: number, h: number): Tongue[] {
  const { p, unit } = b
  const out: Tongue[] = []
  // Feet → knee → hip → shoulder → head, each side. The higher the level, the further up it climbs.
  const sides = [
    [p[27]!, p[25]!, p[23]!, p[11]!, b.head],
    [p[28]!, p[26]!, p[24]!, p[12]!, b.head],
  ]
  const tall = 1 + 0.45 * burst
  for (let i = 0; i < BODY_TONGUES; i++) {
    const line = sides[i % 2]!
    // Legs out of frame (curls, close-ups): start from the lowest part that is in view.
    let from = 0
    while (from < 0.75 && along(line, from).y > h) from += 0.05
    // Evenly spread with a little scatter; the first few always sit at the feet.
    const spread = clamp01((i - 3 + rnd(i) * 3) / BODY_TONGUES)
    const u = mix(from, 1, spread * clamp01(level * 1.1))
    const at = along(line, u)
    const sign = (i >> 1) % 2 ? 1 : -1
    const life = frac(t * (0.55 + rnd(i + 50) * 0.35) + rnd(i + 100))
    const reach = unit * (u < 0.5 ? 0.15 : 0.27)
    const nx = -at.dy * sign
    const ny = at.dx * sign
    const size = swell(life) * (0.65 + rnd(i + 150) * 0.6) * tall
    const height = unit * mix(0.42, 1, level) * size
    const flame: Tongue = {
      x: at.x + nx * reach,
      y: at.y + ny * reach - life * height * 0.35,
      h: height,
      w: unit * mix(0.16, 0.3, level) * size,
      lean: nx * (0.3 + 0.35 * burst),
      curl: nx * 0.45 + Math.sin(t * 3 + i) * 0.6,
    }
    // A smaller lick curls off the outside of each flame.
    out.push(flame, {
      x: flame.x + nx * flame.w * 0.45,
      y: flame.y - flame.h * 0.12,
      h: flame.h * 0.5,
      w: flame.w * 0.5,
      lean: flame.lean + nx * 0.5,
      curl: -flame.curl * 1.3,
    })
  }
  // Above the head near the target.
  const crown = ease(0.6, 1, level)
  if (crown > 0)
    for (let i = 0; i < CROWN_TONGUES; i++) {
      const side = (i / (CROWN_TONGUES - 1)) * 2 - 1
      const life = frac(t * (0.5 + rnd(i + 200) * 0.3) + rnd(i + 210))
      const size = swell(life) * (1 - Math.abs(side) * 0.45) * crown * tall
      out.push({
        x: b.head.x + side * unit * 0.42,
        y: b.head.y + Math.abs(side) * unit * 0.25 - life * unit * 0.2,
        h: unit * 1.5 * size,
        w: unit * 0.42 * size,
        lean: side * 0.22,
        curl: side * 0.2 + Math.sin(t * 2.6 + i * 1.7) * 0.7,
      })
    }
  return out
}

/** No body found: flames along the bottom edge. */
function edgeTongues(t: number, level: number, burst: number, w: number, h: number): Tongue[] {
  return Array.from({ length: EDGE_TONGUES }, (_, i) => {
    const life = frac(t * (0.45 + rnd(i + 300) * 0.35) + rnd(i + 310))
    const size = swell(life) * (0.6 + rnd(i + 320) * 0.6) * (1 + 0.45 * burst)
    return {
      x: ((i + 0.5) / EDGE_TONGUES) * w,
      y: h + 4,
      h: h * mix(0.1, 0.34, level) * size,
      w: w * mix(0.07, 0.12, level) * size,
      lean: Math.sin(t + i) * 0.12,
      curl: Math.sin(t * 2.8 + i) * 0.55,
    }
  })
}

/** Target rep: one ring of flames thrown outward along the ground, once. */
function burstTongues(from: XY, unit: number, since: number, strength: number): Tongue[] {
  const go = 1 - (1 - since) ** 3
  return Array.from({ length: BURST_TONGUES }, (_, i) => {
    const lean = mix(-1.45, 1.45, i / (BURST_TONGUES - 1))
    const d = unit * mix(0.4, 1.5, go) * (0.8 + rnd(i + 400) * 0.4)
    const size = strength * (0.7 + rnd(i + 410) * 0.6)
    return {
      x: from.x + Math.sin(lean) * d,
      y: from.y - Math.cos(lean) * d * 0.55,
      h: unit * 0.75 * size,
      w: unit * 0.2 * size,
      lean,
      curl: Math.sign(lean) * -0.5,
    }
  })
}

function dust(ctx: CanvasRenderingContext2D, from: XY, unit: number, since: number, s: number) {
  ctx.fillStyle = `rgba(178,150,118,${0.4 * s})`
  ctx.beginPath()
  for (let i = 0; i < DUST; i++) {
    const side = i % 2 ? 1 : -1
    const r = unit * (0.12 + 0.2 * since) * (0.6 + rnd(i + 500))
    const x = from.x + side * unit * (0.3 + rnd(i + 510) * 1.3) * (0.5 + since)
    const y = from.y - r * 0.3 - since * unit * 0.12
    ctx.moveTo(x + r, y)
    ctx.ellipse(x, y, r, r * 0.6, 0, 0, TAU)
  }
  ctx.fill()
}

function embers(
  ctx: CanvasRenderingContext2D,
  area: { x: number; y: number; w: number; h: number; size: number },
  t: number,
  level: number,
) {
  const [edge, middle] = flameColors(level)
  const n = Math.round(EMBERS * level)
  for (let i = 0; i < n; i++) {
    const life = frac(t * (0.16 + rnd(i + 600) * 0.16) + rnd(i + 610))
    const size = area.size * (0.5 + rnd(i + 620)) * Math.sin(Math.PI * life)
    const x = area.x + (rnd(i + 630) - 0.5) * area.w + Math.sin(t * 1.4 + i) * area.size * 4
    const y = area.y - life * area.h
    const [r, g, b] = i % 3 ? middle : edge
    ctx.fillStyle = `rgb(${r},${g},${b})`
    // A small slanted diamond: a spark, not a round dot.
    ctx.beginPath()
    ctx.moveTo(x, y - size * 1.8)
    ctx.lineTo(x + size, y)
    ctx.lineTo(x, y + size * 1.8)
    ctx.lineTo(x - size, y)
    ctx.fill()
  }
}

/** Cuts the person out, so nothing is ever drawn over them. Wider than the limbs, for loose clothes. */
function cutOutBody(ctx: CanvasRenderingContext2D, { p, unit, head, headR }: Body) {
  ctx.globalCompositeOperation = 'destination-out'
  ctx.globalAlpha = 1
  ctx.strokeStyle = ctx.fillStyle = '#000'
  ctx.lineCap = ctx.lineJoin = 'round'
  const limb = (ids: number[], width: number) => {
    ctx.lineWidth = unit * width
    ctx.beginPath()
    ids.forEach((i, n) => (n ? ctx.lineTo(p[i]!.x, p[i]!.y) : ctx.moveTo(p[i]!.x, p[i]!.y)))
    ctx.stroke()
  }
  limb([11, 12, 24, 23, 11, 12], 0.36)
  ctx.fill() // torso
  for (const s of [0, 1]) {
    limb([23 + s, 25 + s], 0.38)
    limb([25 + s, 27 + s], 0.28)
    limb([27 + s, 29 + s, 31 + s, 27 + s], 0.25)
    limb([11 + s, 13 + s], 0.27)
    limb([13 + s, 15 + s], 0.22)
    limb([15 + s, 19 + s], 0.22)
  }
  const neck = { x: (p[11]!.x + p[12]!.x) / 2, y: (p[11]!.y + p[12]!.y) / 2 }
  ctx.lineWidth = unit * 0.3
  ctx.beginPath()
  ctx.moveTo(neck.x, neck.y)
  ctx.lineTo(head.x, head.y)
  ctx.stroke()
  // A little past the ears towards the crown, to keep hair clear too.
  const up = Math.hypot(head.x - neck.x, head.y - neck.y) || 1
  ctx.beginPath()
  ctx.arc(
    head.x + ((head.x - neck.x) / up) * headR * 0.25,
    head.y + ((head.y - neck.y) / up) * headR * 0.25,
    headR,
    0,
    TAU,
  )
  ctx.fill()
}

export interface Scene {
  width: number
  height: number
  /** Seconds. */
  time: number
  level: number
  /** ms since the target rep, or null. */
  burstMs: number | null
  body: Body | null
  /** 1 = flames on the body, 0 = along the bottom edge; in between while a pose comes or goes. */
  onBody: number
}

export function drawFlames(ctx: CanvasRenderingContext2D, s: Scene) {
  const { width: w, height: h, time: t, level, body } = s
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.clearRect(0, 0, w, h)
  if (level <= 0.01) return
  const since = s.burstMs === null ? 1 : clamp01(s.burstMs / BURST_MS)
  // Swells over the first fifth, then settles: no sudden frame.
  const burst = ease(0, 0.2, since) * (1 - ease(0.35, 1, since))
  const visible = Math.min(1, level * 5)
  const onBody = body ? s.onBody : 0

  if (onBody < 1) {
    ctx.globalAlpha = visible * (1 - onBody)
    const floor = { x: w / 2, y: h }
    if (burst > 0) dust(ctx, floor, w * 0.35, since, burst)
    const ring = burst > 0 ? burstTongues(floor, w * 0.3, since, burst) : []
    fillTongues(ctx, [...ring, ...edgeTongues(t, level, burst, w, h)], level)
    embers(ctx, { x: w / 2, y: h, w, h: h * 0.7, size: w * 0.008 }, t, level)
  }
  if (body && onBody > 0) {
    ctx.globalAlpha = visible * onBody
    const { unit } = body
    const floor = { x: body.feet.x, y: Math.min(h, body.feet.y + unit * 0.1) }
    if (burst > 0) dust(ctx, floor, unit, since, burst)
    const ring = burst > 0 ? burstTongues(floor, unit, since, burst) : []
    fillTongues(ctx, [...ring, ...bodyTongues(body, t, level, burst, h)], level)
    const area = { x: floor.x, y: floor.y, w: unit * 2.6, h: unit * 3.4, size: unit * 0.035 }
    embers(ctx, area, t, level)
  }
  if (body) cutOutBody(ctx, body)
}
