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
  sets?: []
}

export interface Suggestion {
  suggestionId: string
  type: SuggestionType
  riskLevel: RiskLevel
  reasons: string[]
  response: SuggestionResponse
  date: string
  proposedGoal?: { weeklyGoal: number }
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
  /** Not in the contract yet (asked backend-api); the weekly arc renders only when present. */
  week?: { date: string; outcome: DayOutcome }[]
}
