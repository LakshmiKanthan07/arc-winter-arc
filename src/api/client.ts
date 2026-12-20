import {
  sampleCheckIn,
  sampleInsights,
  sampleLeaderboard,
  sampleRecap,
  sampleSessions,
} from './sample'
import type { SeasonRecap } from '../../shared/rules/recap'
import { bmi, bmiApplies } from '../../shared/rules/body'
import { localDate } from '../forms/schemas'
import { nextMonday } from '../lib/plan'
import type {
  CheckIn,
  Goals,
  NewSession,
  Plan,
  PlanInput,
  GroupSummary,
  Insights,
  Leaderboard,
  LeaderboardMetric,
  PositionInput,
  Profile,
  BodyFields,
  ProfileUpdate,
  WeightEntry,
  Session,
  SuggestionResponse,
} from './types'
import { decideSetVerification } from '../../shared/rules/verification'

export { sampleInsights }

/** Spec §11 routes as in docs/api-contract.md (agent/backend), plus the proposed GET /groups. */
export interface ApiClient {
  getProfile(): Promise<Profile>
  putProfile(body: ProfileUpdate): Promise<Profile>
  /** Own weigh-ins, oldest first (default: the last 365 days). */
  getWeights(): Promise<WeightEntry[]>
  /** Upsert the weigh-in for a local date (today or up to 365 days back). */
  putWeight(date: string, weightKg: number): Promise<WeightEntry>
  deleteWeight(date: string): Promise<void>
  /** Saves a plan: the first starts today, a change starts next Monday (pending). */
  putGoals(body: PlanInput): Promise<Goals>
  /** Drops the pending plan; the current one carries on. */
  cancelPendingGoal(): Promise<void>
  putGym(body: PositionInput): Promise<{ gymSaved: boolean; gymRadiusM: number }>
  postCheckIn(body: PositionInput): Promise<CheckIn>
  postSession(body: NewSession): Promise<Session>
  getSessions(): Promise<Session[]>
  getInsights(): Promise<Insights>
  /** The season recap and the five badges (GET /recap). Nothing private: safe to share. */
  getRecap(): Promise<SeasonRecap>
  respondSuggestion(id: string, response: Exclude<SuggestionResponse, 'pending'>): Promise<void>
  listGroups(): Promise<GroupSummary[]>
  createGroup(body: { name: string; displayName: string }): Promise<GroupSummary>
  joinGroup(body: { inviteCode: string; displayName: string }): Promise<GroupSummary>
  getLeaderboard(groupId: string, metric: LeaderboardMetric): Promise<Leaderboard>
  leaveGroup(groupId: string): Promise<void>
  deleteMe(): Promise<void>
}

/** Dispatched on window when the API answers 401; AuthProvider signs the user out. */
export const UNAUTHORIZED_EVENT = 'arc:unauthorized'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** A check-in never keeps "Checking…" up longer than this. */
export const CHECKIN_TIMEOUT_MS = 10_000

/** Real adapter. Bearer token comes from the auth service (Cognito later). */
export function httpClient(baseUrl: string, getToken: () => Promise<string | null>): ApiClient {
  async function call<T>(
    method: string,
    path: string,
    body?: unknown,
    timeoutMs?: number,
  ): Promise<T> {
    const token = await getToken()
    const res = await fetch(baseUrl + path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    }).catch((e: unknown) => {
      if ((e as Error | null)?.name === 'TimeoutError')
        throw new ApiError(0, 'timeout', 'ARC took too long to answer. Try again in a moment.')
      throw e
    })
    if (res.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as {
        error?: { code: string; message: string }
      } | null
      throw new ApiError(
        res.status,
        err?.error?.code ?? 'http_error',
        err?.error?.message ?? res.statusText,
      )
    }
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
  }
  const id = encodeURIComponent
  return {
    getProfile: async () => {
      // v1.16: the goals sit beside the profile in the response.
      const r = await call<{ profile: Profile } & Goals>('GET', '/profile')
      return { ...r.profile, currentGoal: r.currentGoal, pendingGoal: r.pendingGoal }
    },
    putProfile: async (b) => (await call<{ profile: Profile }>('PUT', '/profile', b)).profile,
    getWeights: async () => (await call<{ weights: WeightEntry[] }>('GET', '/weights')).weights,
    putWeight: async (date, weightKg) =>
      (await call<{ weight: WeightEntry }>('PUT', `/weights/${id(date)}`, { weightKg })).weight,
    deleteWeight: (date) => call('DELETE', `/weights/${id(date)}`),
    putGoals: (b) => call<Goals>('PUT', '/goals', b),
    cancelPendingGoal: () => call('DELETE', '/goals/pending'),
    putGym: (b) => call('PUT', '/gym', b),
    postCheckIn: async (b) =>
      (await call<{ checkIn: CheckIn }>('POST', '/checkins', b, CHECKIN_TIMEOUT_MS)).checkIn,
    postSession: async (b) => (await call<{ session: Session }>('POST', '/sessions', b)).session,
    getSessions: async () => (await call<{ sessions: Session[] }>('GET', '/sessions')).sessions,
    getInsights: () => call('GET', '/insights'),
    getRecap: () => call('GET', '/recap'),
    respondSuggestion: (sid, response) =>
      call('POST', `/suggestions/${id(sid)}/response`, { response }),
    listGroups: async () => (await call<{ groups: GroupSummary[] }>('GET', '/groups')).groups,
    createGroup: async (b) => (await call<{ group: GroupSummary }>('POST', '/groups', b)).group,
    joinGroup: async (b) => (await call<{ group: GroupSummary }>('POST', '/groups/join', b)).group,
    getLeaderboard: (gid, metric) => call('GET', `/groups/${id(gid)}/leaderboard?metric=${metric}`),
    leaveGroup: (gid) => call('DELETE', `/groups/${id(gid)}/me`),
    deleteMe: () => call('DELETE', '/me'),
  }
}

/** In-memory mock adapter used until the backend is deployed. All data is labelled sample. */
export function mockClient(
  opts: {
    delayMs?: number
    insights?: () => Insights
    recap?: () => SeasonRecap
    weights?: WeightEntry[]
    /** Saved sessions, instead of the sample six weeks. */
    sessions?: Session[]
    /** Starting §6.8 body details (demo Arjun). */
    body?: Partial<BodyFields>
    /** The plan in effect (none = a new user before onboarding). */
    plan?: Plan | null
    /** Demo mode: opted in to location, gym saved, sample group joined. */
    demoName?: string
  } = {},
): ApiClient {
  const wait = () => new Promise<void>((r) => setTimeout(r, opts.delayMs ?? 300))
  const insights = opts.insights ?? sampleInsights
  const recap = opts.recap ?? sampleRecap
  const demo = opts.demoName !== undefined
  let profile: Profile = {
    name: opts.demoName ?? 'Aria (sample)',
    trainingDays: [1, 3, 5],
    timezone: 'Asia/Kolkata',
    locationConsent: demo,
    gymSaved: demo,
    gymRadiusM: 150,
    createdAt: '2026-11-01T06:00:00.000Z',
    ...opts.body,
    currentGoal: opts.plan ?? null,
    pendingGoal: null,
  }
  const withBmi = (p: Profile): Profile => {
    const { heightCm: h, weightKg: w, birthYear: y } = p
    return { ...p, bmi: h && w && bmiApplies(y ?? undefined, localDate()) ? bmi(h, w) : null }
  }
  profile = withBmi(profile)
  let sessions = opts.sessions ?? sampleSessions()
  let weights: WeightEntry[] = opts.weights ?? []
  let groups: GroupSummary[] = []
  let answered: Exclude<SuggestionResponse, 'pending'> | null = null
  let n = 0
  const needConsent = (ok: boolean) => {
    if (!ok) throw new ApiError(403, 'consent_required', 'Consent required')
  }
  const group = (name: string, displayName: string, inviteCode = 'WNTR26'): GroupSummary => ({
    groupId: `g-${++n}`,
    name,
    inviteCode,
    memberCount: 4,
    myDisplayName: displayName,
  })
  if (opts.demoName) groups = [group('Winter Arc Crew (sample)', opts.demoName)]
  return {
    async getProfile() {
      await wait()
      return profile
    },
    async putProfile(b) {
      await wait()
      profile = {
        ...profile,
        ...b,
        gymSaved: b.locationConsent && profile.gymSaved,
      }
      profile = withBmi(profile)
      return profile
    },
    async getWeights() {
      await wait()
      return [...weights].sort((a, b) => a.date.localeCompare(b.date))
    },
    async putWeight(date, weightKg) {
      await wait()
      if (date > localDate())
        throw new ApiError(400, 'date_out_of_range', 'Pick today or an earlier day.')
      const entry = { date, weightKg }
      weights = [...weights.filter((x) => x.date !== date), entry]
      return entry
    },
    async deleteWeight(date) {
      await wait()
      weights = weights.filter((x) => x.date !== date)
    },
    async putGoals(b) {
      await wait()
      const today = localDate()
      // Like the server: no goal before today → it starts today (re-saving today replaces it);
      // otherwise the change waits for next Monday and replaces any pending one.
      const fresh = !profile.currentGoal || profile.currentGoal.effectiveFrom >= today
      const goal = { ...b, effectiveFrom: fresh ? today : nextMonday(today) }
      profile = fresh ? { ...profile, currentGoal: goal } : { ...profile, pendingGoal: goal }
      return { currentGoal: profile.currentGoal ?? null, pendingGoal: profile.pendingGoal ?? null }
    },
    async cancelPendingGoal() {
      await wait()
      profile = { ...profile, pendingGoal: null }
    },
    async putGym() {
      await wait()
      needConsent(profile.locationConsent)
      profile = { ...profile, gymSaved: true }
      return { gymSaved: true, gymRadiusM: 150 }
    },
    async postCheckIn(b) {
      await wait()
      needConsent(profile.locationConsent)
      if (!profile.gymSaved) throw new ApiError(409, 'gym_not_set', 'Save your gym first')
      return { ...sampleCheckIn(), accuracyM: b.accuracyM }
    },
    async postSession(b) {
      await wait()
      // Like the server: one session per date; a re-post replaces the fields, appends the sets
      // it hasn't stored yet and totals the day's time.
      const existing = sessions.find((x) => x.date === b.date)
      const sets = b.sets ?? []
      if (
        b.status !== 'skipped' &&
        sets.length === 0 &&
        !existing?.sets.some((x) => x.method === 'camera')
      )
        throw new ApiError(
          400,
          'camera_set_required',
          'Count at least one set with the camera to log this workout. You can still mark the day as skipped.',
        )
      const sessionId = existing?.sessionId ?? `mock-${++n}`
      const daySets = [...(existing?.sets ?? [])]
      for (const { trackingIssue, setId = `${sessionId}-${daySets.length}`, ...set } of sets) {
        if (daySets.some((x) => x.setId === setId)) continue // a retry of a set already stored
        daySets.push({ ...set, setId, sessionId, ...decideSetVerification({ trackingIssue }) })
      }
      const s: Session = {
        ...b,
        sessionId,
        sets: daySets,
        durationSec: daySets.length
          ? daySets.reduce((n, x) => n + x.durationSec + x.restSec, 0)
          : b.durationSec,
      }
      sessions = [s, ...sessions.filter((x) => x.date !== b.date)]
      return s
    },
    async getSessions() {
      await wait()
      return sessions
    },
    async getRecap() {
      await wait()
      return recap()
    },
    async getInsights() {
      await wait()
      const ins = insights()
      const sg = ins.suggestion
      if (!sg || !answered) return ins
      // Accepting a lower target appends a goal, so this week's target drops (like the server).
      const lowered = answered === 'accepted' && sg.type === 'lower_target' && sg.proposedWeeklyGoal
      return {
        ...ins,
        suggestion: { ...sg, response: answered },
        determination: lowered
          ? { ...ins.determination, weeklyCap: sg.proposedWeeklyGoal! }
          : ins.determination,
      }
    },
    async respondSuggestion(_id, response) {
      await wait()
      answered = response
    },
    async listGroups() {
      await wait()
      return groups
    },
    async createGroup(b) {
      await wait()
      const g = { ...group(b.name, b.displayName, 'K7M2QX'), memberCount: 1 }
      groups = [...groups, g]
      return g
    },
    async joinGroup(b) {
      await wait()
      if (b.inviteCode.toUpperCase() !== 'WNTR26')
        throw new ApiError(404, 'not_found', 'No group with that code')
      const g = group('Winter Arc Crew (sample)', b.displayName)
      groups = [...groups.filter((x) => x.inviteCode !== 'WNTR26'), g]
      return g
    },
    async getLeaderboard(groupId, metric) {
      await wait()
      const g = groups.find((x) => x.groupId === groupId)
      if (!g) throw new ApiError(404, 'not_found', 'Group not found')
      return sampleLeaderboard(g, metric)
    },
    async leaveGroup(groupId) {
      await wait()
      groups = groups.filter((x) => x.groupId !== groupId)
    },
    async deleteMe() {
      await wait()
      sessions = []
      weights = []
      groups = []
    },
  }
}
