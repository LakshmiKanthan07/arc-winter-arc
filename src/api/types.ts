// API types for the client. Domain enums, request inputs and stored-record fields come from
// shared/types.ts (data-dynamo); only response shapes that exist solely in docs/api-contract.md
// (backend-api) are declared here.
import type {
  CheckInRejectReason,
  PlanItem,
  SessionInput,
  DayOutcome,
  Exercise,
  LeaderboardEntry as PublicEntry,
  ProfileInput,
  RiskLevel,
  Session as StoredSession,
  Suggestion as StoredSuggestion,
} from '../../shared/types'

export type {
  DayOutcome,
  PlanItem,
  Exercise,
  GoalInput,
  GymInput as PositionInput,
  Method,
  ProfileInput,
  ReasonPreset,
  RiskLevel,
  SessionInput,
  SessionStatus,
  SetInput,
  SuggestionResponse,
  SuggestionType,
  UnverifiedReason,
  WorkoutSet,
} from '../../shared/types'

/** Sessions and suggestions as returned to their owner (no userId). */
/** §6.9: energy and motivation are no longer part of a session. */
export type Session = Omit<StoredSession, 'userId' | 'energy' | 'motivation'>
export type Suggestion = Omit<StoredSuggestion, 'userId'>

export type FitnessLevel = 'beginner' | 'intermediate' | 'advanced'

/** Spec §6.8 body details: optional, private, always metric. `null` = not set (PUT: clears it). */
export interface BodyFields {
  heightCm: number | null
  weightKg: number | null
  birthYear: number | null
  fitnessLevel: FitnessLevel | null
}

/** One weigh-in (at most one per local date). */
export interface WeightEntry {
  date: string
  weightKg: number
}

/** §6.9 PUT /goals body: sessions per week, training days and 1–3 exercises. */
export interface PlanInput {
  weeklyGoal: number
  trainingDays: number[]
  plan: PlanItem[]
}

/**
 * A stored goal (contract v1.16): applies from `effectiveFrom` (append-only history).
 * `plan` is null on goals saved before §6.9; dailyGoal is server-derived, read-only.
 */
export type Plan = Omit<PlanInput, 'plan'> & {
  effectiveFrom: string
  dailyGoal?: number
  plan: PlanItem[] | null
}

/** GET /profile and PUT /goals both return the plan in effect and any pending change. */
export interface Goals {
  currentGoal: Plan | null
  pendingGoal: Plan | null
}

/** POST /sessions body (§6.9: no energy or motivation). */
export type NewSession = Omit<SessionInput, 'energy' | 'motivation'>

type BaseProfile = Omit<ProfileInput, keyof BodyFields>

/** PUT /profile body: the base fields, plus any body fields to change (omitted = kept, null = cleared). */
export type ProfileUpdate = BaseProfile & Partial<BodyFields>

/** GET/PUT /profile response. Raw gym coordinates and faceId are never returned. */
export interface Profile extends BaseProfile, Partial<BodyFields> {
  /** Server-computed; null without height and weight, or under 18. */
  bmi?: number | null
  gymSaved: boolean
  gymRadiusM: number
  faceEnrolled: boolean
  createdAt: string
  /** §6.9: the plan in effect today, and a saved change that starts next Monday. */
  currentGoal?: Plan | null
  pendingGoal?: Plan | null
}

/** POST /checkins response. Everything is server-computed. */
export interface CheckIn {
  checkInId: string
  timestamp: string
  date: string
  distanceM: number
  accuracyM: number
  confirmed: boolean
  notConfirmedReason: CheckInRejectReason | null
  weather: { status: 'ok' | 'unknown' | 'skipped'; feelsLikeC: number | null; rain: boolean | null }
  points: number
  breakdown: { base: number; cold: number; early: number; rain: number; cappedOut: boolean }
}

/** POST /face/verify response (contract v1.5). Always 200, even when the check fails. */
export interface FaceCheck {
  faceCheckId: string
  passed: boolean
  reason: 'liveness_failed' | 'face_mismatch' | 'no_face_enrolled' | 'check_error' | null
  /** Local date the check counts for: only on sets of that day's session. */
  validOn: string
}

/** GET /insights response. All values are rule outputs, not AI. */
export interface Insights {
  risk: {
    level: RiskLevel
    reasons: string[]
    completionPct?: number | null
    plannedDays?: number
    completedDays?: number
    missedInARow?: number
  }
  suggestion: Suggestion | null
  streak: number
  consistencyPct: number
  determination: {
    weekPoints: number
    weekVerifiedPoints: number
    weeklyCap: number
    checkInsCounted: number
  }
  /** Last 6 weeks, oldest first. */
  progress: {
    weekStart: string
    plannedDays: number
    completedDays: number
    reps: number
    bestSet: { exercise: Exercise; reps: number } | null
  }[]
  /** Current week Mon→Sun in the user's timezone. */
  week: { date: string; outcome: DayOutcome }[]
}

/** GET /groups item and POST /groups, /groups/join response. */
export interface GroupSummary {
  groupId: string
  name: string
  inviteCode: string
  memberCount: number
  myDisplayName?: string
}

export type LeaderboardMetric = 'streak' | 'consistency' | 'determination'

/** The four public fields from shared/types plus rank/isMe. Never risk, sleep, motivation or logs. */
export type LeaderboardEntry = PublicEntry & { rank: number; isMe: boolean }

export interface Leaderboard {
  group: { groupId: string; name: string; memberCount: number }
  metric: LeaderboardMetric
  entries: LeaderboardEntry[]
}
