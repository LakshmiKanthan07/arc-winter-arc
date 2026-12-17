import { describe, it } from 'vitest'

// Spec §6.3 / §13. Waits on shared/rules/streak.ts (backend-api, Day 2):
// computeStreak(days: { date, planned, completed, pending? }[]) => number
describe('computeStreak', () => {
  it.todo('5 consecutive completed planned days → 5')
  it.todo('rest days between completed planned days are skipped: Mon ✓, Tue rest, Wed ✓ → 2')
  it.todo('rest days never break the streak, even 6 in a row')
  it.todo('a missed planned day resets to 0: ✓ ✓ ✗ → 0')
  it.todo('✗ then ✓ ✓ → 2 (counts back from the latest finished planned day)')
  it.todo('today pending (planned, not over) neither counts nor breaks: ✓ ✓ + today pending → 2')
  it.todo('session on an unplanned day neither extends nor breaks: ✓, unplanned ✓, ✓ → 2')
  it.todo('shorter counts as completed')
  it.todo('no planned days → 0')
})
