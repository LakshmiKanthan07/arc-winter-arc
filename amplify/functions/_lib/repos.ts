// The slice of data-dynamo's repositories (amplify/functions/_lib/db/) each handler uses.
// Handlers take these by injection so tests can mock them; the entry files pass the real module.
import type {
  CheckIn,
  FaceCheck,
  Goal,
  Group,
  GroupMember,
  MemberStats,
  Profile,
  Session,
  Suggestion,
  WeightEntry,
} from '../../../shared/types'

export interface ProfileRepo extends StatsRepo {
  getProfile(userId: string): Promise<Profile | undefined>
  putProfile(profile: Profile): Promise<void>
  addGoal(goal: Goal): Promise<void>
  getActiveGoal(userId: string, date: string): Promise<Goal | undefined>
  getPendingGoal(userId: string, today: string): Promise<Goal | undefined>
  putPendingGoal(goal: Goal, today: string): Promise<void>
  deletePendingGoal(userId: string, today: string): Promise<boolean>
  deleteAllForUser(userId: string): Promise<void>
  putWeight(entry: WeightEntry): Promise<void>
  listWeights(userId: string, range: { from: string; to: string }): Promise<WeightEntry[]>
  deleteWeight(userId: string, localDate: string): Promise<boolean>
}

export interface FaceCheckRepo {
  putFaceCheck(c: FaceCheck): Promise<void>
  getFaceCheck(userId: string, checkId: string): Promise<FaceCheck | undefined>
  listFaceChecks(userId: string, localDate: string): Promise<FaceCheck[]>
}

export interface FaceRepo extends FaceCheckRepo {
  getProfile(userId: string): Promise<Profile | undefined>
  putProfile(profile: Profile): Promise<void>
}

export interface SessionRepo extends Omit<FaceCheckRepo, 'putFaceCheck'>, StatsRepo {
  getProfile(userId: string): Promise<Profile | undefined>
  getSession(userId: string, date: string): Promise<Session | undefined>
  putSession(session: Session): Promise<void>
  listSessions(userId: string, range: { from: string; to: string }): Promise<Session[]>
  getCheckIn(userId: string, checkInId: string): Promise<CheckIn | undefined>
}

export interface CheckInRepo extends StatsRepo {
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

/** Summarise a user and write the result onto their group memberships. */
export interface StatsRepo extends SummaryRepo {
  updateMemberStats(userId: string, stats: MemberStats): Promise<void>
}

export interface InsightsRepo extends StatsRepo {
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

export interface GroupRepo extends StatsRepo {
  createGroup(group: Group, owner: GroupMember): Promise<boolean>
  getGroupIdByInvite(code: string): Promise<string | undefined>
  getGroup(groupId: string): Promise<Group | undefined>
  getMember(groupId: string, userId: string): Promise<GroupMember | undefined>
  listMembers(groupId: string): Promise<GroupMember[]>
  joinGroup(member: GroupMember): Promise<'joined' | 'already_member' | 'full'>
  listMyGroups(userId: string): Promise<{ group: Group; member: GroupMember }[]>
  removeGroupMember(groupId: string, userId: string): Promise<boolean>
}
