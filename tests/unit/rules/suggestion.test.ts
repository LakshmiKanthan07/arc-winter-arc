import { describe, expect, it } from 'vitest'
import { pickSuggestion, type SuggestionInput } from '../../../shared/rules/suggestion'

// Spec §6.2. Priority: pain → returning after a break → low energy/sleep → no time → missed day →
// low completion. Base input fires nothing.
const none: SuggestionInput = {
  latestEnergy: 4,
  latestSleep: 8,
  missedPlannedDates: [],
  lowCompletion: false,
  completedDaysLast14: 8,
  weeklyGoal: 4,
}
const pick = (over: Partial<SuggestionInput>) => pickSuggestion({ ...none, ...over })

// Three Mondays: 2026-11-30, 2026-12-07, 2026-12-14.
const twoMondays = ['2026-11-30', '2026-12-14']

describe('pickSuggestion — each signal alone', () => {
  it('nothing fires → null', () => {
    expect(pick({})).toBeNull()
  })
  it('first session after 7 days off → restart_gradually', () => {
    expect(pick({ gapDaysBeforeLatest: 7 })?.type).toBe('restart_gradually')
  })
  it('6 days off → no restart suggestion', () => {
    expect(pick({ gapDaysBeforeLatest: 6 })).toBeNull()
  })
  it('energy 2 → lighter_or_rest; energy 3 → nothing', () => {
    expect(pick({ latestEnergy: 2 })?.type).toBe('lighter_or_rest')
    expect(pick({ latestEnergy: 3 })).toBeNull()
  })
  it('sleep 5.5 h → lighter_or_rest; 6 h → nothing', () => {
    expect(pick({ latestSleep: 5.5 })?.type).toBe('lighter_or_rest')
    expect(pick({ latestSleep: 6 })).toBeNull()
  })
  it('reason no_time → shorter_workout', () => {
    expect(pick({ latestReason: 'no_time' })?.type).toBe('shorter_workout')
  })
  it('same weekday missed in 2 of the last 3 weeks → move_day with that weekday (Monday = 1)', () => {
    expect(pick({ missedPlannedDates: twoMondays })).toMatchObject({ type: 'move_day', weekday: 1 })
  })
  it('two different weekdays missed once each → no move_day', () => {
    expect(pick({ missedPlannedDates: ['2026-11-30', '2026-12-09'] })).toBeNull()
  })
  it('low completion → lower_target with a goal below the current one', () => {
    const s = pick({ lowCompletion: true, completedDaysLast14: 2, weeklyGoal: 4 })
    expect(s?.type).toBe('lower_target')
    expect(s?.proposedGoal?.weeklyGoal).toBeGreaterThanOrEqual(1)
    expect(s?.proposedGoal?.weeklyGoal).toBeLessThan(4)
  })
  it('low completion with a weekly goal of 1 → no lower_target (cannot go lower)', () => {
    expect(pick({ lowCompletion: true, weeklyGoal: 1 })).toBeNull()
  })
})

describe('pickSuggestion — priority order', () => {
  const all: Partial<SuggestionInput> = {
    gapDaysBeforeLatest: 10,
    latestEnergy: 1,
    latestSleep: 4,
    latestReason: 'no_time',
    missedPlannedDates: twoMondays,
    lowCompletion: true,
  }
  it('pain overrides everything → see_professional', () => {
    expect(pick({ ...all, latestReason: 'pain_injury: knee' })?.type).toBe('see_professional')
  })
  it('free-text injury also → see_professional', () => {
    expect(pick({ latestReason: 'hurt my shoulder, injury' })?.type).toBe('see_professional')
  })
  it('a word that merely contains "pain" is not pain: "no time, was painting" → shorter_workout', () => {
    expect(pick({ latestReason: 'no time, was painting the flat' })?.type).toBe('shorter_workout')
  })
  it('see_professional advice points to a qualified professional', () => {
    expect(pick({ latestReason: 'pain_injury' })?.reasons.join(' ')).toMatch(
      /qualified professional/,
    )
  })
  it('break beats low energy', () => {
    expect(pick(all)?.type).toBe('restart_gradually')
  })
  it('low energy beats no time', () => {
    expect(pick({ ...all, gapDaysBeforeLatest: undefined })?.type).toBe('lighter_or_rest')
  })
  it('no time beats missed day', () => {
    expect(
      pick({ ...all, gapDaysBeforeLatest: undefined, latestEnergy: 4, latestSleep: 8 })?.type,
    ).toBe('shorter_workout')
  })
  it('missed day beats low completion', () => {
    expect(
      pick({
        ...all,
        gapDaysBeforeLatest: undefined,
        latestEnergy: 4,
        latestSleep: 8,
        latestReason: undefined,
      })?.type,
    ).toBe('move_day')
  })
})
