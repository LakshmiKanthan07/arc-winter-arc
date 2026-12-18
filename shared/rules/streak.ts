// Streak (spec §6.3): consecutive completed planned days, walking back from the latest finished one.

export interface StreakDay {
  date: string
  planned: boolean
  completed: boolean
  /** Today, not over yet: neither counts nor breaks. */
  pending?: boolean
}

export const computeStreak = (days: StreakDay[]): number => {
  let streak = 0
  for (const d of [...days].sort((a, b) => b.date.localeCompare(a.date))) {
    if (d.pending || !d.planned) continue // rest/unplanned days never extend or break it
    if (!d.completed) break
    streak++
  }
  return streak
}
