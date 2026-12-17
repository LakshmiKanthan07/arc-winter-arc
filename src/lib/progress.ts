import type { Session } from '../api/types.tmp'

export const shortDate = (d: string) =>
  new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })

/** Reps per exercise for each of the progress weeks (display aggregation only). */
export function repsByWeek(weekStarts: string[], sessions: Session[]) {
  return weekStarts.map((weekStart, i) => {
    const end = weekStarts[i + 1] ?? '9999-12-31'
    const row: Record<string, number | string> = {
      week: shortDate(weekStart),
      squat: 0,
      pushup: 0,
      curl: 0,
    }
    for (const s of sessions)
      if (s.date >= weekStart && s.date < end)
        for (const set of s.sets) row[set.exercise] = (row[set.exercise] as number) + set.reps
    return row
  })
}

/** Weekdays trained in at least half of the weeks that had any session. */
export function usualDays(sessions: Session[]): number[] {
  const counts = new Array<number>(7).fill(0)
  const weeks = new Set<string>()
  for (const s of sessions) {
    if (s.status === 'skipped') continue
    const d = new Date(`${s.date}T00:00:00`)
    counts[d.getDay()]!++
    const monday = new Date(d)
    monday.setDate(d.getDate() - ((d.getDay() + 6) % 7))
    weeks.add(monday.toDateString())
  }
  return counts.flatMap((c, day) => (weeks.size > 0 && c / weeks.size >= 0.5 ? [day] : []))
}
