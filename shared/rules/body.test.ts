import { describe, expect, it } from 'vitest'
import {
  bmi,
  bmiApplies,
  cmToFtIn,
  ftInToCm,
  HEIGHT_CM,
  kgToLb,
  lbToKg,
  suggestedTarget,
  WEIGHT_KG,
} from './body'

describe('bmi', () => {
  it('weight / (height m)², one decimal', () => {
    expect(bmi(175, 70)).toBe(22.9)
    expect(bmi(180, 81)).toBe(25)
    expect(bmi(160, 55.5)).toBe(21.7)
  })
  it('range edges stay finite', () => {
    expect(bmi(HEIGHT_CM.min, WEIGHT_KG.max)).toBe(350)
    expect(bmi(HEIGHT_CM.max, WEIGHT_KG.min)).toBe(4)
  })
})

describe('bmiApplies', () => {
  it('17 this year → no; 18 this year → yes', () => {
    expect(bmiApplies(2009, '2026-12-19')).toBe(false)
    expect(bmiApplies(2008, '2026-12-19')).toBe(true)
    expect(bmiApplies(2008, '2026-01-01')).toBe(true)
  })
  it('unknown birth year → may be shown', () => {
    expect(bmiApplies(undefined, '2026-12-19')).toBe(true)
  })
})

describe('suggestedTarget (§6.8 table)', () => {
  it.each([
    [undefined, 8, 5, 8],
    ['beginner', 8, 5, 8],
    ['intermediate', 12, 10, 12],
    ['advanced', 15, 15, 15],
  ] as const)('%s → squat %i, push-up %i, curl %i', (level, squat, pushup, curl) => {
    expect(suggestedTarget('squat', level)).toBe(squat)
    expect(suggestedTarget('pushup', level)).toBe(pushup)
    expect(suggestedTarget('curl', level)).toBe(curl)
  })
})

describe('unit conversions', () => {
  it('kg ↔ lb, one decimal, round-trips', () => {
    expect(kgToLb(70)).toBe(154.3)
    expect(lbToKg(154.3)).toBe(70)
    expect(lbToKg(kgToLb(WEIGHT_KG.min))).toBe(WEIGHT_KG.min)
    expect(lbToKg(kgToLb(WEIGHT_KG.max))).toBe(WEIGHT_KG.max)
  })
  it('cm ↔ ft-in, whole inches and whole cm', () => {
    expect(cmToFtIn(175)).toEqual({ ft: 5, in: 9 })
    expect(cmToFtIn(182.9)).toEqual({ ft: 6, in: 0 })
    expect(ftInToCm(5, 9)).toBe(175)
    expect(ftInToCm(6, 0)).toBe(183)
    expect(cmToFtIn(HEIGHT_CM.min)).toEqual({ ft: 3, in: 3 })
    expect(cmToFtIn(HEIGHT_CM.max)).toEqual({ ft: 8, in: 2 })
  })
})
