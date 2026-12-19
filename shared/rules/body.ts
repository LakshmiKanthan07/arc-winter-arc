// Body details (spec §6.8). Rules, not AI. Body data is private: never in risk, streak, score,
// the leaderboard, group pages or the recap. Storage is always metric.
import type { Exercise } from '../types'

export const HEIGHT_CM = { min: 100, max: 250 } as const
export const WEIGHT_KG = { min: 25, max: 350 } as const
export const BIRTH_YEAR_MIN = 1925
/** Youngest allowed age: birth year ≤ current year − 13. */
export const MIN_AGE = 13
/** Adult BMI doesn't apply below this age. */
export const ADULT_AGE = 18
/** Weigh-ins can be logged up to this many days back (today included as day 0). */
export const WEIGHT_LOG_DAYS = 365

export const FITNESS_LEVELS = ['beginner', 'intermediate', 'advanced'] as const
export type FitnessLevel = (typeof FITNESS_LEVELS)[number]

const round1 = (n: number) => Math.round(n * 10) / 10

/** weight / (height m)², one decimal. */
export const bmi = (heightCm: number, weightKg: number): number =>
  round1(weightKg / (heightCm / 100) ** 2)

/**
 * Only the birth year is known, so the age used is the one reached this calendar year
 * (born 2008 → 18 in 2026). Unknown birth year → BMI may be shown.
 */
export const bmiApplies = (birthYear: number | undefined, today: string): boolean =>
  birthYear === undefined || Number(today.slice(0, 4)) - birthYear >= ADULT_AGE

/** Only a suggestion: the default in Live set. ARC never raises it on its own. */
const TARGETS: Record<FitnessLevel, Record<Exercise, number>> = {
  beginner: { squat: 8, pushup: 5, curl: 8 },
  intermediate: { squat: 12, pushup: 10, curl: 12 },
  advanced: { squat: 15, pushup: 15, curl: 15 },
}
export const suggestedTarget = (exercise: Exercise, level?: FitnessLevel): number =>
  TARGETS[level ?? 'beginner'][exercise]

// ---- unit conversions for the UI (display only; values are stored metric) ----

const LB_PER_KG = 2.204_622_621_8
const CM_PER_IN = 2.54

export const kgToLb = (kg: number): number => round1(kg * LB_PER_KG)
export const lbToKg = (lb: number): number => round1(lb / LB_PER_KG)

export const cmToFtIn = (cm: number): { ft: number; in: number } => {
  const total = Math.round(cm / CM_PER_IN)
  return { ft: Math.floor(total / 12), in: total % 12 }
}
/** Whole centimetres. */
export const ftInToCm = (ft: number, inches: number): number =>
  Math.round((ft * 12 + inches) * CM_PER_IN)
