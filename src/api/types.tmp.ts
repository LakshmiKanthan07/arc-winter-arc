// TEMPORARY: local copies of domain types until data-dynamo publishes shared/types.ts.
// Swap every import of this file for '../../shared/types' once it lands, then delete it.

export type SessionStatus = 'done' | 'shorter' | 'skipped'
export type Method = 'camera' | 'timer' | 'manual'
export type ReasonPreset = 'no_time' | 'tired' | 'sick' | 'pain_injury' | 'other'
export type RiskLevel = 'insufficient_data' | 'low' | 'moderate' | 'high'
export type SuggestionType =
  | 'restart_gradually'
  | 'lighter_or_rest'
  | 'shorter_workout'
  | 'move_day'
  | 'lower_target'
  | 'see_professional'
export type SuggestionResponse = 'pending' | 'accepted' | 'rejected'
/** Derived per planned day; not stored. */
export type DayOutcome = 'completed' | 'missed' | 'pending' | 'rest'

/** PUT /profile body. userId comes from the token, never the body. */
export interface ProfileInput {
  name: string
  trainingDays: number[] // 0=Sun..6=Sat
  timezone: string
  locationConsent: boolean
  faceConsent: boolean
}

/** PUT /goals body. */
export interface GoalInput {
  weeklyGoal: number
  dailyGoal: number
  trainingDays: number[]
}

/** POST /sessions body. The server decides verified/points. */
export interface SessionInput {
  date: string // YYYY-MM-DD, local
  status: SessionStatus
  energy: number
  motivation: number
  sleep: number
  /** A preset value or free text, max 200 chars. */
  reason?: string
  durationSec: number
  method: Method
  sets?: SetInput[]
}

export interface Suggestion {
  suggestionId: string
  type: SuggestionType
  riskLevel: RiskLevel
  reasons: string[]
  response: SuggestionResponse
  date: string
  /** lower_target only. */
  proposedWeeklyGoal?: number
  /** move_day: the planned weekday (0 = Sun) that keeps being missed. */
  weekday?: number
}

/** GET /insights response (docs/api-contract.md on agent/backend). */
export interface Insights {
  risk: {
    level: RiskLevel
    reasons: string[]
    completionPct?: number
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
  /** Current week Mon→Sun in the user's timezone (contract v1.2). */
  week: { date: string; outcome: DayOutcome }[]
}

export type Exercise = 'squat' | 'pushup' | 'curl'
export type UnverifiedReason =
  | 'no_face_enrolled'
  | 'liveness_failed'
  | 'face_mismatch'
  | 'tracking_lost'
  | 'second_person'
  | 'check_error'
  | 'no_consent'

/** GET/PUT /profile response. Raw gym coordinates and faceId are never returned. */
export interface Profile extends ProfileInput {
  gymSaved: boolean
  gymRadiusM: number
  faceEnrolled: boolean
  createdAt: string
  goal?: (GoalInput & { effectiveFrom: string }) | null
}

/** PUT /gym and POST /checkins body; coordinates are read only on tap and never stored. */
export interface PositionInput {
  lat: number
  lng: number
  accuracyM: number
}

export interface CheckIn {
  checkInId: string
  timestamp: string
  date: string
  distanceM: number
  accuracyM: number
  confirmed: boolean
  notConfirmedReason: 'outside_radius' | 'low_accuracy' | 'already_checked_in_today' | null
  weather: { status: 'ok' | 'unknown' | 'skipped'; feelsLikeC: number | null; rain: boolean | null }
  points: number
  breakdown: { base: number; cold: number; early: number; rain: number; cappedOut: boolean }
}

export interface SetInput {
  exercise: Exercise
  reps: number
  durationSec: number
  restSec: number
  corrected: boolean
  method: Method
  faceCheckId?: string
  trackingIssue?: 'tracking_lost' | 'second_person'
}

export interface WorkoutSet extends SetInput {
  setId: string
  sessionId: string
  verified: boolean
  unverifiedReason?: UnverifiedReason
}

export interface Session extends Omit<SessionInput, 'sets'> {
  sessionId: string
  livenessPassed: boolean
  sets: WorkoutSet[]
}

export interface FaceCheck {
  faceCheckId: string
  passed: boolean
  reason: 'liveness_failed' | 'face_mismatch' | 'no_face_enrolled' | 'check_error' | null
  /** Local date the check counts for: only on sets of that day's session (contract v1.5). */
  validOn: string
}

export interface GroupSummary {
  groupId: string
  name: string
  inviteCode: string
  memberCount: number
  /** Proposed GET /groups field (asked backend-api). */
  myDisplayName?: string
}

export type LeaderboardMetric = 'streak' | 'consistency' | 'determination'

/** Only these four public fields plus rank/isMe; never risk, reasons, sleep, motivation or logs. */
export interface LeaderboardEntry {
  rank: number
  displayName: string
  streak: number
  consistencyPct: number
  determinationScore: number
  isMe: boolean
}

export interface Leaderboard {
  group: { groupId: string; name: string; memberCount: number }
  metric: LeaderboardMetric
  entries: LeaderboardEntry[]
}
