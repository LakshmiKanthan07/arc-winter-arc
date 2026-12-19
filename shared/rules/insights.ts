// Turns a user's goals, sessions and check-ins into the numbers on Home, Progress and the leaderboard.
// Pure: the caller loads the records (≥ 42 days of sessions, this week's check-ins).
import type { CheckIn, DayOutcome, Goal, Session } from '../types'
import { addDays, daysBetween, weekStart, weekdayOf } from './dates'
import { computeRisk, type RiskDay } from './risk'
import { computeStreak } from './streak'
import type { SuggestionInput } from './suggestion'

export interface SummaryInput {
  today: string
  /** First day ARC knows about (profile creation, local date). */
  startDate: string
  goals: Goal[]
  /** Used when no goal exists yet. */
  fallbackTrainingDays: number[]
  sessions: Session[]
  /** This week's check-ins (Mon → today). */
  checkIns: CheckIn[]
}

const RISK_WINDOW = 14
const PROGRESS_WEEKS = 6

export const goalOn = (goals: Goal[], date: string): Goal | undefined =>
  goals
    .filter((g) => g.effectiveFrom <= date)
    .reduce<Goal | undefined>(
      (best, g) => (!best || g.effectiveFrom > best.effectiveFrom ? g : best),
      undefined,
    )

/** Day-by-day rules shared by the summary and the season recap. */
export const dayRules = (s: Omit<SummaryInput, 'checkIns'>) => {
  const byDate = new Map(s.sessions.map((x) => [x.date, x]))
  const start = [s.startDate, ...s.sessions.map((x) => x.date)].sort()[0]!

  const plannedOn = (date: string) => {
    if (date < start) return false
    const days = goalOn(s.goals, date)?.trainingDays ?? s.fallbackTrainingDays
    return days.includes(weekdayOf(date))
  }
  const completedOn = (date: string) => {
    const x = byDate.get(date)
    return x !== undefined && x.status !== 'skipped'
  }
  const outcome = (date: string): DayOutcome => {
    if (!plannedOn(date)) return 'rest'
    if (completedOn(date)) return 'completed'
    return date >= s.today ? 'pending' : 'missed'
  }
  const range = (from: string, to: string) =>
    Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i))
  return { byDate, start, plannedOn, completedOn, outcome, range }
}

export const summarise = (s: SummaryInput) => {
  const { byDate, start, plannedOn, completedOn, outcome, range } = dayRules(s)

  // ---- risk (last 14 days, pending days left out) ----
  const riskDays: RiskDay[] = range(addDays(s.today, -(RISK_WINDOW - 1)), s.today)
    .filter((d) => outcome(d) !== 'pending')
    .map((d) => ({ date: d, planned: plannedOn(d), completed: completedOn(d) }))

  const thisWeek = weekStart(s.today)
  const weekAvg = (monday: string) => {
    const ms = range(monday, addDays(monday, 6)).flatMap((d) => byDate.get(d)?.motivation ?? [])
    return ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : undefined
  }
  const motivation = [-14, -7, 0].map((o) => weekAvg(addDays(thisWeek, o)))
  const historyDays = daysBetween(start, s.today) + 1
  const risk = computeRisk({
    days: riskDays,
    historyDays,
    ...(motivation.every((m) => m !== undefined) && { weeklyMotivation: motivation as number[] }),
  })

  // ---- streak (from the start, today pending neither counts nor breaks) ----
  const streak = computeStreak(
    range(start, s.today).map((d) => ({
      date: d,
      planned: plannedOn(d),
      completed: completedOn(d),
      pending: outcome(d) === 'pending',
    })),
  )

  // §6.3: a session on an unplanned day adds to totals (Home's "n of goal"); streak/risk above ignore it.
  const week = range(thisWeek, addDays(thisWeek, 6)).map((date) => ({
    date,
    outcome: !plannedOn(date) && completedOn(date) ? ('completed' as const) : outcome(date),
  }))

  const progress = Array.from({ length: PROGRESS_WEEKS }, (_, i) => {
    const monday = addDays(thisWeek, -7 * (PROGRESS_WEEKS - 1 - i))
    const days = range(monday, addDays(monday, 6))
    const sets = days.flatMap((d) => byDate.get(d)?.sets ?? [])
    const best = sets.reduce<(typeof sets)[number] | undefined>(
      (b, x) => (!b || x.reps > b.reps ? x : b),
      undefined,
    )
    return {
      weekStart: monday,
      plannedDays: days.filter((d) => ['completed', 'missed'].includes(outcome(d))).length,
      completedDays: days.filter((d) => outcome(d) === 'completed').length,
      reps: sets.reduce((n, x) => n + x.reps, 0),
      bestSet: best ? { exercise: best.exercise, reps: best.reps } : null,
    }
  })

  // ---- Determination Score this week; leaderboard counts only days with a face-verified set ----
  const confirmed = s.checkIns.filter(
    (c) => c.confirmed && c.localDate >= thisWeek && c.localDate <= s.today,
  )
  const verifiedDay = (date: string) => byDate.get(date)?.sets.some((x) => x.verified) ?? false
  const goalToday = goalOn(s.goals, s.today)
  const weeklyGoal = goalToday?.weeklyGoal ?? s.fallbackTrainingDays.length
  const determination = {
    weekPoints: confirmed.reduce((n, c) => n + c.points, 0),
    weekVerifiedPoints: confirmed
      .filter((c) => verifiedDay(c.localDate))
      .reduce((n, c) => n + c.points, 0),
    weeklyCap: weeklyGoal,
    checkInsCounted: confirmed.filter((c) => c.points > 0).length,
  }

  // ---- inputs for the one suggestion ----
  const past = s.sessions
    .filter((x) => x.date <= s.today)
    .sort((a, b) => b.date.localeCompare(a.date))
  const [latest, previous] = past
  const recent = latest !== undefined && latest.date >= addDays(s.today, -1)
  const gapFrom = previous?.date ?? (latest && start < latest.date ? start : undefined)
  const gap = latest && gapFrom ? daysBetween(gapFrom, latest.date) - (previous ? 1 : 0) : undefined
  const last21 = range(addDays(s.today, -21), addDays(s.today, -1))
  const ratio = risk.stats.plannedDays ? risk.stats.completedDays / risk.stats.plannedDays : 1
  const suggestionInput: SuggestionInput = {
    ...(latest?.reason !== undefined && { latestReason: latest.reason }),
    ...(latest && { latestEnergy: latest.energy, latestSleep: latest.sleep }),
    ...(recent && gap !== undefined && { gapDaysBeforeLatest: gap }),
    missedPlannedDates: last21.filter((d) => outcome(d) === 'missed'),
    completedPlannedDates: last21.filter((d) => outcome(d) === 'completed'),
    lowCompletion: risk.level !== 'insufficient_data' && ratio < 0.75,
    completedDaysLast14: risk.stats.completedDays,
    weeklyGoal,
  }

  return {
    risk,
    streak,
    consistencyPct: risk.stats.completionPct ?? 0,
    week,
    progress,
    determination,
    suggestionInput,
    goalToday,
  }
}
