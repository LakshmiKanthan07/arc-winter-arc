import { expect, test } from 'vitest'
import { parseBody, parseWeight, type BodyDraft } from './body'

const draft = (d: Partial<BodyDraft> = {}): BodyDraft => ({
  heightUnit: 'cm',
  cm: '',
  ft: '',
  inch: '',
  weightUnit: 'kg',
  weight: '',
  birthYear: '',
  fitnessLevel: '',
  ...d,
})

test('all empty is fine: every field is optional (null)', () => {
  expect(parseBody(draft())).toEqual({
    ok: true,
    value: { heightCm: null, weightKg: null, birthYear: null, fitnessLevel: null },
  })
})

test('ft/in and lb are stored metric', () => {
  const r = parseBody(
    draft({
      heightUnit: 'ftin',
      ft: '5',
      inch: '10',
      weightUnit: 'lb',
      weight: '160',
      fitnessLevel: 'advanced',
    }),
  )
  expect(r).toEqual({
    ok: true,
    value: { heightCm: 178, weightKg: 72.6, birthYear: null, fitnessLevel: 'advanced' },
  })
})

test('§6.8 ranges: height 100–250, weight 25–350, birth year 1925 to year−13', () => {
  expect(parseBody(draft({ cm: '99' })).ok).toBe(false)
  expect(parseBody(draft({ cm: '250' })).ok).toBe(true)
  expect(parseBody(draft({ weight: '24.9' })).ok).toBe(false)
  expect(parseBody(draft({ weight: '350' })).ok).toBe(true)
  expect(parseBody(draft({ birthYear: '1924' }), 2026).ok).toBe(false)
  expect(parseBody(draft({ birthYear: '2013' }), 2026).ok).toBe(true)
  expect(parseBody(draft({ birthYear: '2014' }), 2026).ok).toBe(false)
  expect(parseBody(draft({ weight: '72.46' }))).toMatchObject({ value: { weightKg: 72.5 } })
})

test('a weigh-in: kg to one decimal, lb converted, out of range explained', () => {
  expect(parseWeight('72.44', 'kg')).toBe(72.4)
  expect(parseWeight('160', 'lb')).toBe(72.6)
  expect(parseWeight('', 'kg')).toMatch(/Enter your weight/)
  expect(parseWeight('500', 'kg')).toMatch(/between 25 and 350/)
})
