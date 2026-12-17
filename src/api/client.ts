import type {
  GoalInput,
  Insights,
  ProfileInput,
  SessionInput,
  SuggestionResponse,
} from './types.tmp'

/** Phase 1 subset of spec §11. Later routes (checkins, face, groups, me) join as their screens land. */
export interface ApiClient {
  putProfile(body: ProfileInput): Promise<void>
  putGoals(body: GoalInput): Promise<void>
  postSession(body: SessionInput): Promise<{ sessionId: string }>
  getInsights(): Promise<Insights>
  respondSuggestion(id: string, response: Exclude<SuggestionResponse, 'pending'>): Promise<void>
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Real adapter. Bearer token comes from the auth service (Cognito later). */
export function httpClient(baseUrl: string, getToken: () => Promise<string | null>): ApiClient {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const token = await getToken()
    const res = await fetch(baseUrl + path, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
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
  return {
    putProfile: (b) => call('PUT', '/profile', b),
    putGoals: (b) => call('PUT', '/goals', b),
    postSession: (b) => call('POST', '/sessions', b),
    getInsights: () => call('GET', '/insights'),
    respondSuggestion: (id, response) =>
      call('POST', `/suggestions/${encodeURIComponent(id)}/response`, { response }),
  }
}

/** Sample data (labelled as such in the UI): demo user slipping from 4 to 1 session a week. */
export function sampleInsights(): Insights {
  const reasons = [
    'Only 1 of 8 planned sessions done in the last 14 days',
    '3 planned sessions missed in a row',
  ]
  return {
    risk: {
      level: 'high',
      reasons,
      completionPct: 12.5,
      plannedDays: 8,
      completedDays: 1,
      missedInARow: 3,
    },
    suggestion: {
      suggestionId: 'sample-1',
      type: 'lower_target',
      riskLevel: 'high',
      reasons,
      response: 'pending',
      date: '2026-12-17',
      proposedGoal: { weeklyGoal: 2 },
    },
    streak: 0,
    consistencyPct: 12.5,
    determination: { weekPoints: 25, weekVerifiedPoints: 0, weeklyCap: 3, checkInsCounted: 1 },
    week: [
      { date: '2026-12-14', outcome: 'missed' },
      { date: '2026-12-15', outcome: 'rest' },
      { date: '2026-12-16', outcome: 'completed' },
      { date: '2026-12-17', outcome: 'pending' },
      { date: '2026-12-18', outcome: 'rest' },
      { date: '2026-12-19', outcome: 'pending' },
      { date: '2026-12-20', outcome: 'rest' },
    ],
  }
}

/** In-memory mock adapter used until the backend is deployed. */
export function mockClient(opts: { delayMs?: number; insights?: () => Insights } = {}): ApiClient {
  const wait = () => new Promise<void>((r) => setTimeout(r, opts.delayMs ?? 300))
  const insights = opts.insights ?? sampleInsights
  let n = 0
  return {
    async putProfile() {
      await wait()
    },
    async putGoals() {
      await wait()
    },
    async postSession() {
      await wait()
      return { sessionId: `mock-${++n}` }
    },
    async getInsights() {
      await wait()
      return insights()
    },
    async respondSuggestion() {
      await wait()
    },
  }
}
