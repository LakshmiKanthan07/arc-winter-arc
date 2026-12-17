import { describe, expect, it } from 'vitest'
import { computeRisk } from '../../../shared/rules/risk'
import { days } from './days'

// Spec §6.1 / §13. Planned days in a 14-day window are at most 14, so 49 % and 74 % can't be made
// exactly; these use the nearest ratios either side of each threshold. Each case also pins the stats,
// so a wrong pattern can't pass by accident.
const risk = (pattern: string, extra: { weeklyMotivation?: number[]; historyDays?: number } = {}) =>
  computeRisk({ days: days(pattern), historyDays: 28, ...extra })

describe('computeRisk — completion thresholds', () => {
  it('6/14 done (42.9 %, < 50 %) → high, reason says how many', () => {
    const r = risk('xoxoxooxooxoox')
    expect(r.stats).toMatchObject({ plannedDays: 14, completedDays: 6, missedInARow: 0 })
    expect(r.level).toBe('high')
    expect(r.reasons.join(' ')).toMatch(/6 of 14/)
  })

  it('7/14 done (exactly 50 %) → moderate, not high', () => {
    const r = risk('xoxoxoxoxoxoox')
    expect(r.stats).toMatchObject({ plannedDays: 14, completedDays: 7, missedInARow: 0 })
    expect(r.level).toBe('moderate')
  })

  it('7/10 done (70 %, < 75 %) → moderate', () => {
    const r = risk('xxoxxoxxox....')
    expect(r.stats).toMatchObject({ plannedDays: 10, completedDays: 7, missedInARow: 0 })
    expect(r.level).toBe('moderate')
  })

  it('3/4 done (exactly 75 %) → low', () => {
    const r = risk('.x.x.o.x......')
    expect(r.stats).toMatchObject({ plannedDays: 4, completedDays: 3, completionPct: 75 })
    expect(r.level).toBe('low')
    expect(r.reasons).toEqual([])
  })
})

describe('computeRisk — misses in a row', () => {
  it('3 latest planned misses with 75 % completion → high, reason names the 3 misses', () => {
    const r = risk('..xxxxxxxxxooo')
    expect(r.stats).toMatchObject({ plannedDays: 12, completedDays: 9, missedInARow: 3 })
    expect(r.level).toBe('high')
    expect(r.reasons.join(' ')).toMatch(/3 planned sessions missed in a row/)
  })

  it('2 latest planned misses with 83 % completion → low', () => {
    const r = risk('..xxxxxxxxxxoo')
    expect(r.stats).toMatchObject({ missedInARow: 2 })
    expect(r.level).toBe('low')
  })

  it('rest days between misses do not break the run: o . o . o → 3 in a row → high', () => {
    const r = risk('xxxxxxxxxo.o.o')
    expect(r.stats).toMatchObject({ plannedDays: 12, completedDays: 9, missedInARow: 3 })
    expect(r.level).toBe('high')
  })

  // Open question (sent to organizer): the rule only counts the most recent run of misses.
  // An older run of 3 inside the window followed by a completed day does not fire.
  it('older run of 3 misses followed by a completed day → trigger does not fire (as implemented)', () => {
    const r = risk('xxoooxxxxxxxxx')
    expect(r.stats).toMatchObject({ completedDays: 11, missedInARow: 0 })
    expect(r.level).toBe('low')
  })
})

describe('computeRisk — rest days and unplanned sessions', () => {
  it('rest days with no log are never misses: 4/4 planned + 10 rest days → low', () => {
    const r = risk('x...x...x...x.')
    expect(r.stats).toMatchObject({ plannedDays: 4, completedDays: 4, completionPct: 100 })
    expect(r.level).toBe('low')
  })

  it('unplanned-day sessions do not count in completion', () => {
    const r = risk('o+x+x+x+......')
    expect(r.stats).toMatchObject({ plannedDays: 4, completedDays: 3, completionPct: 75 })
    expect(r.level).toBe('low')
  })
})

describe('computeRisk — motivation trend', () => {
  const full = 'x.x.x.x.x.x.x.'

  it('weekly motivation 4 → 3 → 2 (down 2 weeks running) with 100 % done → moderate', () => {
    const r = risk(full, { weeklyMotivation: [4, 3, 2] })
    expect(r.level).toBe('moderate')
    expect(r.reasons.join(' ')).toMatch(/motivation/i)
  })

  it('only 2 weeks of data (4 → 3) → trend does not fire → low', () => {
    expect(risk(full, { weeklyMotivation: [4, 3] }).level).toBe('low')
  })

  it('down one week then flat (4 → 3 → 3) → low', () => {
    expect(risk(full, { weeklyMotivation: [4, 3, 3] }).level).toBe('low')
  })

  it('uses the latest 3 weeks: 5 → 2 → 3 → 2 → low (last two are not both drops)', () => {
    expect(risk(full, { weeklyMotivation: [5, 2, 3, 2] }).level).toBe('low')
  })
})

describe('computeRisk — history and combining', () => {
  it('13 days of history → insufficient_data with no reasons', () => {
    const r = risk('oooooooooooooo', { historyDays: 13 })
    expect(r).toMatchObject({ level: 'insufficient_data', reasons: [] })
  })

  it('14 days of history → a real level', () => {
    expect(risk('x.x.x.x.x.x.x.', { historyDays: 14 }).level).toBe('low')
  })

  it('several triggers → highest level, every fired reason returned', () => {
    const r = risk('oooxoxoxxxxooo', { weeklyMotivation: [4, 3, 2] })
    expect(r.stats).toMatchObject({ plannedDays: 14, completedDays: 6, missedInARow: 3 })
    expect(r.level).toBe('high')
    expect(r.reasons).toHaveLength(3)
  })
})
