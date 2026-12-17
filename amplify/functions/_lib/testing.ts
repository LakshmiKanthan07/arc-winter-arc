// Test helpers: build HTTP API v2 events and in-memory fakes of the repositories.
import type { CheckIn, FaceCheck, Goal, Profile, Session, Suggestion } from '../../../shared/types'
import type { HttpEvent, HttpResult } from './http'

export const event = (
  routeKey: string,
  opts: { sub?: string; body?: unknown; query?: Record<string, string> } = {},
): HttpEvent => ({
  routeKey,
  ...(opts.body !== undefined && {
    body: typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body),
  }),
  ...(opts.query && { queryStringParameters: opts.query }),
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
  return {
    faceChecks,
    deleteAllForUser: async (userId: string) => {
      profiles.delete(userId)
      for (const xs of [goals, sessions, checkIns, suggestions, faceChecks] as {
        userId: string
      }[][])
        for (let i = xs.length - 1; i >= 0; i--) if (xs[i]!.userId === userId) xs.splice(i, 1)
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
