import type { Suggestion, SuggestionType } from '../api/types.tmp'

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** UI copy for each suggestion type (the rule that picks it lives on the server). */
export function suggestionText(
  s: Pick<Suggestion, 'type' | 'proposedGoal' | 'proposedWeeklyGoal' | 'weekday'>,
): string {
  // shortcut: contract says proposedGoal.weeklyGoal, shared/types says proposedWeeklyGoal; accept both until they agree.
  const goal = s.proposedWeeklyGoal ?? s.proposedGoal?.weeklyGoal
  const day = s.weekday === undefined ? 'This day' : DAY_NAMES[s.weekday]
  const text: Record<SuggestionType, string> = {
    see_professional:
      'Rest it and see a qualified professional (doctor or physio) about the pain before training again.',
    restart_gradually: 'Welcome back. Restart gently: a short, easy session this time.',
    lighter_or_rest: 'You’re low on energy or sleep. Go lighter today, or take a rest day.',
    shorter_workout: 'Short on time? A 20-minute session still counts.',
    move_day: `${day} keeps getting missed. Try moving it to a day that suits you better.`,
    lower_target: goal
      ? `Try ${goal} a week for now. You can raise it again any time.`
      : 'Try a lower weekly target for now. You can raise it again any time.',
  }
  return text[s.type]
}
