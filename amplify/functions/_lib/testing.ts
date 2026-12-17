// Test helpers: build HTTP API v2 events and in-memory fakes of the repositories.
import type { Goal, Profile, Session } from '../../../shared/types'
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
  return {
    profiles,
    goals,
    sessions,
    getProfile: async (userId: string) => profiles.get(userId),
    putProfile: async (p: Profile) => void profiles.set(p.userId, p),
    addGoal: async (g: Goal) => void goals.push(g),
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
