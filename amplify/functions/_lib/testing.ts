// Test helpers: build HTTP API v2 events and in-memory fakes of the repositories.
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
import type { HttpEvent, HttpResult } from './http'

export const event = (
  routeKey: string,
  opts: {
    sub?: string
    body?: unknown
    query?: Record<string, string>
    path?: Record<string, string>
  } = {},
): HttpEvent => ({
  routeKey,
  ...(opts.body !== undefined && {
    body: typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
  }),
  ...(opts.query && { queryStringParameters: opts.query }),
  ...(opts.path && { pathParameters: opts.path }),
  requestContext:
    opts.sub === undefined ? {} : { authorizer: { jwt: { claims: { sub: opts.sub } } } },
})

export const parse = (res: HttpResult) => JSON.parse(res.body ?? 'null')

export const profile = (userId: string, extra: Partial<Profile> = {}): Profile => ({
  userId,
  name: 'Sample user',
  trainingDays: [1, 3, 5],
  timezone: 'Asia/Kolkata',
  gymRadiusM: 150,
  locationConsent: true,
  faceConsent: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  ...extra,
})

/** In-memory store keyed by userId, so tests can prove one user never sees another's data. */
export const memoryRepo = () => {
  const profiles = new Map<string, Profile>()
  const goals: Goal[] = []
  const sessions: Session[] = []
  const checkIns: CheckIn[] = []
  const suggestions: Suggestion[] = []
  const faceChecks: FaceCheck[] = []
  const weights: WeightEntry[] = []
  const groups = new Map<string, Group>()
  const invites = new Map<string, string>()
  const members: GroupMember[] = []
  return {
    groups,
    members,
    createGroup: async (g: Group, owner: GroupMember) => {
      if (invites.has(g.inviteCode)) return false
      invites.set(g.inviteCode, g.groupId)
      groups.set(g.groupId, g)
      members.push(owner)
      return true
    },
    getGroupIdByInvite: async (code: string) => invites.get(code),
    getGroup: async (id: string) => groups.get(id),
    getMember: async (groupId: string, userId: string) =>
      members.find((m) => m.groupId === groupId && m.userId === userId),
    listMembers: async (groupId: string) => members.filter((m) => m.groupId === groupId),
    joinGroup: async (m: GroupMember): Promise<'joined' | 'already_member' | 'full'> => {
      const g = groups.get(m.groupId)
      if (!g) throw new Error('no group')
      const existing = members.find((x) => x.groupId === m.groupId && x.userId === m.userId)
      if (existing) {
        existing.displayName = m.displayName
        return 'already_member'
      }
      if (g.memberCount >= 20) return 'full'
      g.memberCount++
      members.push(m)
      return 'joined'
    },
    listMyGroups: async (userId: string) =>
      members
        .filter((m) => m.userId === userId)
        .map((member) => ({ group: groups.get(member.groupId)!, member })),
    updateMemberStats: async (userId: string, stats: MemberStats) => {
      for (const m of members) if (m.userId === userId) m.stats = stats
    },
    removeGroupMember: async (groupId: string, userId: string) => {
      const i = members.findIndex((m) => m.groupId === groupId && m.userId === userId)
      if (i < 0) return false
      members.splice(i, 1)
      const g = groups.get(groupId)!
      g.memberCount--
      if (g.memberCount === 0) groups.delete(groupId)
      return true
    },
    faceChecks,
    deleteAllForUser: async (userId: string) => {
      profiles.delete(userId)
      for (const xs of [goals, sessions, checkIns, suggestions, faceChecks, weights] as {
        userId: string
      }[][])
        for (let i = xs.length - 1; i >= 0; i--) if (xs[i]!.userId === userId) xs.splice(i, 1)
    },
    weights,
    putWeight: async (w: WeightEntry) => {
      const i = weights.findIndex((x) => x.userId === w.userId && x.localDate === w.localDate)
      if (i >= 0) weights.splice(i, 1)
      weights.push(w)
    },
    listWeights: async (userId: string, r: { from: string; to: string }) =>
      weights
        .filter((w) => w.userId === userId && w.localDate >= r.from && w.localDate <= r.to)
        .sort((a, b) => a.localDate.localeCompare(b.localDate)),
    deleteWeight: async (userId: string, date: string) => {
      const i = weights.findIndex((x) => x.userId === userId && x.localDate === date)
      if (i >= 0) weights.splice(i, 1)
      return i >= 0
    },
    putFaceCheck: async (c: FaceCheck) => void faceChecks.push(c),
    getFaceCheck: async (userId: string, id: string) =>
      faceChecks.find((c) => c.userId === userId && c.checkId === id),
    listFaceChecks: async (userId: string, date: string) =>
      faceChecks.filter((c) => c.userId === userId && c.localDate === date),
    profiles,
    goals,
    sessions,
    checkIns,
    suggestions,
    listGoals: async (userId: string) => goals.filter((g) => g.userId === userId),
    putCheckIn: async (c: CheckIn): Promise<'saved' | 'already_checked_in_today'> => {
      if (
        c.confirmed &&
        checkIns.some((x) => x.userId === c.userId && x.confirmed && x.localDate === c.localDate)
      )
        return 'already_checked_in_today'
      checkIns.push(c)
      return 'saved'
    },
    getCheckIn: async (userId: string, id: string) =>
      checkIns.find((c) => c.userId === userId && c.checkInId === id),
    listCheckIns: async (userId: string, r: { from: string; to: string }) =>
      checkIns.filter((c) => c.userId === userId && c.localDate >= r.from && c.localDate <= r.to),
    putSuggestion: async (x: Suggestion) => void suggestions.push(x),
    getSuggestion: async (userId: string, id: string) =>
      suggestions.find((x) => x.userId === userId && x.suggestionId === id),
    getLatestSuggestion: async (userId: string) =>
      suggestions
        .filter((x) => x.userId === userId)
        .sort((a, b) => b.suggestionId.localeCompare(a.suggestionId))[0],
    respondToSuggestion: async (userId: string, id: string, response: 'accepted' | 'rejected') => {
      const x = suggestions.find((y) => y.userId === userId && y.suggestionId === id)
      if (!x) return { status: 'not_found' as const }
      if (x.response !== 'pending') return { status: 'already_answered' as const }
      x.response = response
      return { status: 'ok' as const, suggestion: x }
    },
    getProfile: async (userId: string) => profiles.get(userId),
    putProfile: async (p: Profile) => void profiles.set(p.userId, p),
    addGoal: async (g: Goal) => {
      const i = goals.findIndex((x) => x.userId === g.userId && x.effectiveFrom === g.effectiveFrom)
      if (i >= 0) goals[i] = g
      else goals.push(g)
    },
    getActiveGoal: async (userId: string, date: string) =>
      goals
        .filter((g) => g.userId === userId && g.effectiveFrom <= date)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0],
    getPendingGoal: async (userId: string, today: string) =>
      goals
        .filter((g) => g.userId === userId && g.effectiveFrom > today)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0],
    putPendingGoal: async (g: Goal, today: string) => {
      if (g.effectiveFrom <= today) throw new Error('goal_not_pending')
      for (let i = goals.length - 1; i >= 0; i--)
        if (goals[i]!.userId === g.userId && goals[i]!.effectiveFrom > today) goals.splice(i, 1)
      goals.push(g)
    },
    deletePendingGoal: async (userId: string, today: string) => {
      const before = goals.length
      for (let i = goals.length - 1; i >= 0; i--)
        if (goals[i]!.userId === userId && goals[i]!.effectiveFrom > today) goals.splice(i, 1)
      return goals.length < before
    },
    getSession: async (userId: string, date: string) =>
      sessions.find((s) => s.userId === userId && s.date === date),
    putSession: async (s: Session) => {
      const i = sessions.findIndex((x) => x.userId === s.userId && x.date === s.date)
      if (i >= 0) sessions[i] = s
      else sessions.push(s)
    },
    listSessions: async (userId: string, r: { from: string; to: string }) =>
      sessions.filter((s) => s.userId === userId && s.date >= r.from && s.date <= r.to),
  }
}
