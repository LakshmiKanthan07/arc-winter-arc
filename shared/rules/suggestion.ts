// One suggestion (spec §6.2), in priority order. Pain/injury overrides everything.
import type { SuggestionType } from '../types'

export interface SuggestionInput {
  /** Reason on the latest session (preset like "pain_injury: …" or free text). */
  latestReason?: string
  latestEnergy?: number
  latestSleep?: number
  /** Days off before the latest session, when it ended a gap (undefined if no earlier history). */
  gapDaysBeforeLatest?: number
  /** Planned days missed in the last 3 weeks (YYYY-MM-DD). */
  missedPlannedDates: string[]
  /** Risk is moderate/high because of completion (not only motivation). */
  lowCompletion: boolean
  completedDaysLast14: number
  weeklyGoal: number
}

export interface SuggestionPick {
  type: SuggestionType
  reasons: string[]
  /** move_day: the weekday (0 = Sunday) that keeps being missed. */
  weekday?: number
  /** lower_target: the proposed new weekly goal. */
  proposedGoal?: { weeklyGoal: number }
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const PAIN = /pain|injur/i
const NO_TIME = /^no_time\b|no time/i

const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay()

export const pickSuggestion = (s: SuggestionInput): SuggestionPick | null => {
  if (s.latestReason && PAIN.test(s.latestReason))
    return {
      type: 'see_professional',
      reasons: [
        'You mentioned pain or an injury. Please check with a qualified professional before training.',
      ],
    }
  if (s.gapDaysBeforeLatest !== undefined && s.gapDaysBeforeLatest >= 7)
    return {
      type: 'restart_gradually',
      reasons: [`First session after ${s.gapDaysBeforeLatest} days off`],
    }
  if (
    (s.latestEnergy !== undefined && s.latestEnergy <= 2) ||
    (s.latestSleep !== undefined && s.latestSleep < 6)
  )
    return { type: 'lighter_or_rest', reasons: ['Low energy or under 6 hours of sleep last time'] }
  if (s.latestReason && NO_TIME.test(s.latestReason))
    return { type: 'shorter_workout', reasons: ['Time was the problem last time'] }

  const byDay = new Map<number, number>()
  for (const d of s.missedPlannedDates) byDay.set(weekdayOf(d), (byDay.get(weekdayOf(d)) ?? 0) + 1)
  const repeat = [...byDay].find(([, n]) => n >= 2)
  if (repeat)
    return {
      type: 'move_day',
      weekday: repeat[0],
      reasons: [`${WEEKDAYS[repeat[0]]} was missed in ${repeat[1]} of the last 3 weeks`],
    }

  if (s.lowCompletion && s.weeklyGoal > 1) {
    // Aim just above what actually happened (completed per week + 1), always below the current goal.
    const weeklyGoal = Math.max(
      1,
      Math.min(s.weeklyGoal - 1, Math.round(s.completedDaysLast14 / 2) + 1),
    )
    return {
      type: 'lower_target',
      proposedGoal: { weeklyGoal },
      reasons: [`A target of ${weeklyGoal} a week fits what you've managed lately`],
    }
  }
  return null
}
