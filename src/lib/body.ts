import {
  BIRTH_YEAR_MIN,
  FITNESS_LEVELS,
  ftInToCm,
  HEIGHT_CM,
  lbToKg,
  MIN_AGE,
  WEIGHT_KG,
} from '../../shared/rules/body'
import type { BodyFields, FitnessLevel } from '../api/types'

export type HeightUnit = 'cm' | 'ftin'
export type WeightUnit = 'kg' | 'lb'

/** What the About you form holds: strings as typed, plus the chosen units. */
export interface BodyDraft {
  heightUnit: HeightUnit
  cm: string
  ft: string
  inch: string
  weightUnit: WeightUnit
  weight: string
  birthYear: string
  fitnessLevel: string
}

const num = (s: string) => (s.trim() === '' ? null : Number(s))

/** Form strings → metric BodyFields (empty = null), or per-field messages. */
export function parseBody(
  d: BodyDraft,
  year = new Date().getFullYear(),
):
  | { ok: true; value: BodyFields }
  | { ok: false; errors: Partial<Record<keyof BodyFields, string>> } {
  const errors: Partial<Record<keyof BodyFields, string>> = {}

  let heightCm: number | null = null
  if (d.heightUnit === 'cm') heightCm = num(d.cm)
  else if (d.ft.trim() || d.inch.trim()) heightCm = ftInToCm(num(d.ft) ?? 0, num(d.inch) ?? 0)
  if (heightCm !== null) {
    heightCm = Math.round(heightCm)
    if (!Number.isFinite(heightCm) || heightCm < HEIGHT_CM.min || heightCm > HEIGHT_CM.max)
      errors.heightCm = `Enter a height between ${HEIGHT_CM.min} and ${HEIGHT_CM.max} cm (about 3 ft 3 in to 8 ft 2 in).`
  }

  let weightKg = num(d.weight)
  if (weightKg !== null) {
    weightKg = d.weightUnit === 'lb' ? lbToKg(weightKg) : Math.round(weightKg * 10) / 10
    if (!Number.isFinite(weightKg) || weightKg < WEIGHT_KG.min || weightKg > WEIGHT_KG.max)
      errors.weightKg = `Enter a weight between ${WEIGHT_KG.min} and ${WEIGHT_KG.max} kg (about 55 to 770 lb).`
  }

  const birthYear = num(d.birthYear)
  if (
    birthYear !== null &&
    (!Number.isInteger(birthYear) || birthYear < BIRTH_YEAR_MIN || birthYear > year - MIN_AGE)
  )
    errors.birthYear = `Enter a year between ${BIRTH_YEAR_MIN} and ${year - MIN_AGE}.`

  const fitnessLevel = (FITNESS_LEVELS as readonly string[]).includes(d.fitnessLevel)
    ? (d.fitnessLevel as FitnessLevel)
    : null

  if (Object.keys(errors).length) return { ok: false, errors }
  return { ok: true, value: { heightCm, weightKg, birthYear, fitnessLevel } }
}

/** One weigh-in typed in the chosen unit → kg (one decimal), or a message. */
export function parseWeight(s: string, unit: WeightUnit): number | string {
  const n = num(s)
  if (n === null || !Number.isFinite(n)) return 'Enter your weight.'
  const kg = unit === 'lb' ? lbToKg(n) : Math.round(n * 10) / 10
  if (kg < WEIGHT_KG.min || kg > WEIGHT_KG.max)
    return `Enter a weight between ${WEIGHT_KG.min} and ${WEIGHT_KG.max} kg.`
  return kg
}

export const LEVEL_TEXT: Record<FitnessLevel, string> = {
  beginner: 'Beginner',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
}

/** Spec §6.8 wording, word for word. */
export const BMI_NOTE =
  'BMI is a rough population measure, not a verdict on your health. For advice, talk to a qualified professional.'
export const BMI_UNDER_18_NOTE =
  'Adult BMI doesn’t apply under 18, so ARC doesn’t show it. For advice, talk to a qualified professional.'
