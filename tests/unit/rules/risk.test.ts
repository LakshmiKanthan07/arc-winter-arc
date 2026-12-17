import { describe, it } from 'vitest'

// Spec §6.1 / §13. Waits on shared/rules/risk.ts (backend-api, Day 2):
// computeRisk({ days: { date, planned, completed }[], weeklyMotivation?: number[], historyDays }) => { level, reasons }
// Planned days in a 14-day window are at most 14, so 49 % and 74 % are not reachable exactly;
// the window cases use the nearest integer ratios on each side of the threshold.
describe('computeRisk', () => {
  describe('completion thresholds', () => {
    it.todo('6/14 planned done (42.9 %, < 50 %) → high, reasons mention completion')
    it.todo('7/14 planned done (50 %) → moderate (50 % is not high)')
    it.todo('7/10 planned done (70 %, < 75 %) → moderate')
    it.todo('3/4 planned done (75 %) → low')
    it.todo(
      'if a pct-level helper is exposed: 0.49 → high, 0.50 → moderate, 0.74 → moderate, 0.75 → low',
    )
  })

  describe('misses in a row', () => {
    it.todo(
      '3 planned sessions missed in a row with 80 % completion → high, reason names the 3 misses',
    )
    it.todo('2 planned misses in a row (completion ≥ 75 %) → low')
    it.todo('3 misses separated by rest days still count as 3 in a row')
  })

  describe('rest days', () => {
    it.todo(
      'rest (unplanned) days with no log are never misses: 4/4 planned done + 10 empty rest days → low',
    )
    it.todo('unplanned-day sessions add to totals but not to completion')
  })

  describe('motivation trend', () => {
    it.todo('weekly motivation 4 → 3 → 2 (down 2 weeks running) with 100 % completion → moderate')
    it.todo('only 2 weeks of motivation data → trend trigger does not fire → low')
    it.todo('down one week, flat the next → low')
  })

  it.todo('historyDays 13 → insufficient_data with reasons []')
  it.todo('historyDays 14 → a real level is computed')
  it.todo('several triggers → highest level wins, all fired reasons returned')
  it.todo('done and shorter both count as completed')
})
