// One suggestion (spec §6.2), in priority order. Pain/injury overrides everything, then:
// returning after a break, low sleep, no time, missed day, low completion.
import type { SuggestionType } from '../types'
import { weekdayOf } from './dates'

export interface SuggestionInput {
  /** Reason on the latest session (preset like "pain_injury: …" or free text). */
  latestReason?: string
  latestSleep?: number
  /** Days off before the latest session, when it ended a gap (undefined if no earlier history). */
  gapDaysBeforeLatest?: number
  /** Planned days missed in the last 3 weeks (YYYY-MM-DD). */
  missedPlannedDates: string[]
  /**
   * Planned days completed in the same 3 weeks. When given, move_day fires only if the user mostly
   * keeps their OTHER planned weekdays (≥ 50%) — missing everything is a target problem, not a day problem.
   */
  completedPlannedDates?: string[]
  /** Completion in the last 14 days is under 75% (risk moderate/high from completion). */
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
// Word-bounded so "painting" or "Spain" don't count; the pain_injury preset always does.
const PAIN = /pain_injury|\bpains?\b|\bpainful\b|\binjur(y|ies|ed)\b/i
const NO_TIME = /^no_time\b|no time/i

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
  // §6.9: energy was removed, so sleep alone triggers this.
  if (s.latestSleep !== undefined && s.latestSleep < 6)
    return { type: 'lighter_or_rest', reasons: ['Under 6 hours of sleep last time'] }
  if (s.latestReason && NO_TIME.test(s.latestReason))
    return { type: 'shorter_workout', reasons: ['Time was the problem last time'] }

  const byDay = new Map<number, number>()
  for (const d of s.missedPlannedDates) byDay.set(weekdayOf(d), (byDay.get(weekdayOf(d)) ?? 0) + 1)
  const repeat = [...byDay].find(([, n]) => n >= 2)
  const othersKept = (day: number) => {
    if (!s.completedPlannedDates) return true
    const done = s.completedPlannedDates.filter((d) => weekdayOf(d) !== day).length
    const missed = s.missedPlannedDates.filter((d) => weekdayOf(d) !== day).length
    return done + missed === 0 || done / (done + missed) >= 0.5 // a one-day plan has no others
  }
  if (repeat && othersKept(repeat[0]))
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
