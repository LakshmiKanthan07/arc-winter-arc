import { describe, expect, it } from 'vitest'
import { computeStreak } from '../../../shared/rules/streak'
import { days } from './days'

// Spec §6.3 / §13. x done, o missed, . rest, + unplanned session, p today pending.
const cases: [string, string, number][] = [
  ['5 completed planned days in a row', 'xxxxx', 5],
  ['rest day between completed days is skipped', 'x.x', 2],
  ['6 rest days in a row never break it', 'x......x', 2],
  ['a missed planned day resets to 0', 'xxo', 0],
  ['counts back from the latest finished planned day', 'oxx', 2],
  ['today pending neither counts nor breaks', 'xxp', 2],
  ['unplanned session neither extends nor breaks', 'x+x', 2],
  ['unplanned session does not rescue a miss', 'xo+', 0],
  ['no planned days → 0', '....', 0],
  ['empty history → 0', '', 0],
]

describe('computeStreak', () => {
  for (const [name, pattern, expected] of cases) {
    it(`${name}: ${pattern || '(none)'} → ${expected}`, () => {
      expect(computeStreak(days(pattern))).toBe(expected)
    })
  }

  it('input order does not matter', () => {
    expect(computeStreak(days('oxx.x').reverse())).toBe(3)
  })
})
