// The slice of data-dynamo's repositories (amplify/functions/_lib/db/) each handler uses.
// Handlers take these by injection so tests can mock them; the entry files pass the real module.
import type { Goal, Profile, Session } from '../../../shared/types'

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
