/** Unbroken-run logic for the rep animation (F12): under 4 s between reps grows the fire; 4 s or more fades it. */
export const RUN_GAP_MS = 4000
export const FADE_MS = 1500

export interface Run {
  length: number
  lastRepAt: number | null
}

export const emptyRun: Run = { length: 0, lastRepAt: null }

export function onRep(run: Run, now: number): Run {
  const unbroken = run.lastRepAt !== null && now - run.lastRepAt < RUN_GAP_MS
  return { length: unbroken ? run.length + 1 : 1, lastRepAt: now }
}

/**
 * Fire intensity 0–1 at time `now`: grows with run length, fades out after a pause.
 * It reaches full at `target` reps (default 8 = +0.1 a rep), so a low demo target still builds.
 */
export function intensity(run: Run, now: number, target = 8): number {
  if (run.lastRepAt === null) return 0
  const base = Math.min(1, 0.2 + (0.8 * run.length) / Math.max(1, target))
  const idle = now - run.lastRepAt
  if (idle < RUN_GAP_MS) return base
  return Math.max(0, base * (1 - (idle - RUN_GAP_MS) / FADE_MS))
}
