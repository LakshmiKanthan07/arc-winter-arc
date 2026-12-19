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
  FaceCheck,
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
  UnverifiedReason,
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
  createLivenessSession(): Promise<{ sessionId: string; region: string }>
  enrollFace(sessionId: string): Promise<void>
  verifyFace(
    body: { kind: 'liveness'; sessionId: string } | { kind: 'still'; imageBase64: string },
  ): Promise<FaceCheck>
  deleteFace(): Promise<void>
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
    createLivenessSession: () => call('POST', '/face/liveness-session', {}),
    enrollFace: (sessionId) => call('POST', '/face/enroll', { sessionId }),
    verifyFace: (b) => call('POST', '/face/verify', b),
    deleteFace: () => call('DELETE', '/face'),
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
    /** Starting §6.8 body details (demo Arjun). */
    body?: Partial<BodyFields>
    /** The plan in effect (none = a new user before onboarding). */
    plan?: Plan | null
    /** Demo: the teammate is holding the phone, so face checks fail. */
    faceMismatch?: () => boolean
    /** Demo mode: opted in to location and face, gym saved, face enrolled, sample group joined. */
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
    faceConsent: demo,
    gymSaved: demo,
    gymRadiusM: 150,
    faceEnrolled: demo,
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
  let sessions = sampleSessions()
  let weights: WeightEntry[] = opts.weights ?? []
  let groups: GroupSummary[] = []
  let answered: Exclude<SuggestionResponse, 'pending'> | null = null
  const faceChecks = new Map<
    string,
    { passed: boolean; reason?: UnverifiedReason; used: boolean }
  >()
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
        faceEnrolled: b.faceConsent && profile.faceEnrolled,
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
      // Like the server: one session per date; a re-post replaces the fields and appends sets.
      const existing = sessions.find((x) => x.date === b.date)
      const sessionId = existing?.sessionId ?? `mock-${++n}`
      const s: Session = {
        ...b,
        sessionId,
        livenessPassed: existing?.livenessPassed ?? false,
        sets: [
          ...(existing?.sets ?? []),
          ...(b.sets ?? []).map((set, i) => {
            const check = set.faceCheckId ? faceChecks.get(set.faceCheckId) : undefined
            const v = decideSetVerification({
              ...set,
              faceConsent: profile.faceConsent,
              faceEnrolled: profile.faceEnrolled,
              ...(check && { faceCheck: check, faceCheckUsed: check.used }),
            })
            if (check) check.used = true
            return {
              ...set,
              setId: `${sessionId}-${(existing?.sets.length ?? 0) + i}`,
              sessionId,
              ...v,
            }
          }),
        ],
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
    async createLivenessSession() {
      await wait()
      needConsent(profile.faceConsent)
      return { sessionId: 'mock-liveness', region: 'us-east-1' }
    },
    async enrollFace() {
      await wait()
      needConsent(profile.faceConsent)
      profile = { ...profile, faceEnrolled: true }
    },
    async verifyFace() {
      await wait()
      needConsent(profile.faceConsent)
      const reason = !profile.faceEnrolled
        ? ('no_face_enrolled' as const)
        : opts.faceMismatch?.()
          ? ('face_mismatch' as const)
          : null
      const faceCheckId = `mock-face-${++n}`
      faceChecks.set(faceCheckId, { passed: !reason, ...(reason && { reason }), used: false })
      return {
        faceCheckId,
        passed: !reason,
        reason,
        validOn: new Date().toLocaleDateString('en-CA'),
      }
    },
    async deleteFace() {
      await wait()
      profile = { ...profile, faceEnrolled: false }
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
