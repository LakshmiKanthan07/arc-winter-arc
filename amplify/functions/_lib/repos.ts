// The slice of data-dynamo's repositories (amplify/functions/_lib/db/) each handler uses.
// Handlers take these by injection so tests can mock them; the entry files pass the real module.
import type { CheckIn, Goal, Profile, Session, Suggestion } from '../../../shared/types'

export interface ProfileRepo {
  getProfile(userId: string): Promise<Profile | undefined>
  putProfile(profile: Profile): Promise<void>
  addGoal(goal: Goal): Promise<void>
  getActiveGoal(userId: string, date: string): Promise<Goal | undefined>
}

export interface SessionRepo {
  getProfile(userId: string): Promise<Profile | undefined>
  getSession(userId: string, date: string): Promise<Session | undefined>
  putSession(session: Session): Promise<void>
  listSessions(userId: string, range: { from: string; to: string }): Promise<Session[]>
}

export interface CheckInRepo {
  getProfile(userId: string): Promise<Profile | undefined>
  getActiveGoal(userId: string, date: string): Promise<Goal | undefined>
  putCheckIn(c: CheckIn): Promise<'saved' | 'already_checked_in_today'>
  listCheckIns(userId: string, range: { from: string; to: string }): Promise<CheckIn[]>
}

export type RespondResult =
  | { status: 'ok'; suggestion: Suggestion }
  | { status: 'not_found' }
  | { status: 'already_answered' }

/** Everything needed to summarise one user (insights, leaderboard). */
export interface SummaryRepo {
  getProfile(userId: string): Promise<Profile | undefined>
  listGoals(userId: string): Promise<Goal[]>
  listSessions(userId: string, range: { from: string; to: string }): Promise<Session[]>
  listCheckIns(userId: string, range: { from: string; to: string }): Promise<CheckIn[]>
}

export interface InsightsRepo extends SummaryRepo {
  getActiveGoal(userId: string, date: string): Promise<Goal | undefined>
  addGoal(goal: Goal): Promise<void>
  getLatestSuggestion(userId: string): Promise<Suggestion | undefined>
  putSuggestion(s: Suggestion): Promise<void>
  respondToSuggestion(
    userId: string,
    id: string,
    response: 'accepted' | 'rejected',
  ): Promise<RespondResult>
}
