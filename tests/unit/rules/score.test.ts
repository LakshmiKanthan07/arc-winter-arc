import { describe, it } from 'vitest'

// Spec §6.5 / §13. Waits on shared/rules/score.ts (backend-api, Day 2):
// determinationPoints({ feelsLikeC, rain, localHour, weatherOk, confirmedThisWeekBefore, weeklyGoal }, bands?)
//   => { points, weatherUnknown }
// Default bands: < 10 °C +15, < 15 °C +10, < 20 °C +5 (only one applies). Responses: tests/fixtures/weather.ts.
describe('determinationPoints', () => {
  describe('temperature bands (after 8 am, no rain, under cap)', () => {
    it.todo('9.9 °C → 25')
    it.todo('10 °C → 20')
    it.todo('14.9 °C → 20')
    it.todo('15 °C → 15')
    it.todo('19.9 °C → 15')
    it.todo('20 °C → 10')
  })

  describe('8 am', () => {
    it.todo('localHour 7 (07:59), 20 °C → 15 (+5 before 8)')
    it.todo('localHour 8 (08:00), 20 °C → 10')
  })

  it.todo('rain at 20 °C → 15')
  it.todo('9 °C + rain + 7 am → 10 + 15 + 5 + 5 = 35 (maximum)')

  describe('weather service down', () => {
    it.todo('weatherOk false at 9 am → 10, weatherUnknown true')
    // Spec says "award the base 10 points" on failure; backend plans 10 + 5 before 8 am. Asked the organizer.
    it.todo('weatherOk false at 7 am → OPEN QUESTION: 10 (spec literal) or 15 (backend plan)')
  })

  describe('weekly cap', () => {
    it.todo('weeklyGoal 3, confirmedThisWeekBefore 2 (3rd check-in) → full points')
    it.todo('weeklyGoal 3, confirmedThisWeekBefore 3 (4th check-in) → 0')
  })

  it.todo('custom bands (Delhi) override the defaults')
})
