import type { Suggestion, SuggestionType } from '../api/types.tmp'

/** UI copy for each suggestion type (the rule that picks it lives on the server). */
export function suggestionText(s: Pick<Suggestion, 'type' | 'proposedGoal'>): string {
  const text: Record<SuggestionType, string> = {
    see_professional:
      'Rest it and see a qualified professional (doctor or physio) about the pain before training again.',
    restart_gradually: 'Welcome back. Restart gently: a short, easy session this time.',
    lighter_or_rest: 'You’re low on energy or sleep. Go lighter today, or take a rest day.',
    shorter_workout: 'Short on time? A 20-minute session still counts.',
    move_day: 'This day keeps getting missed. Try moving it to a day that suits you better.',
    lower_target: `Lower your weekly target to ${s.proposedGoal?.weeklyGoal ?? 'fewer'} sessions for now. You can raise it again any time.`,
  }
  return text[s.type]
}
