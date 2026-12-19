// ARC shared domain types + Zod schemas (spec §10, arc-domain §2 and §4).
// Pure: no AWS SDK, no DOM, no I/O. Owner: data-dynamo.
import { z } from 'zod'

// ---------- primitives ----------

/** Local calendar date, YYYY-MM-DD. */
export const LocalDate = z.iso.date()
/** ISO-8601 instant with offset, e.g. 2026-12-17T06:30:00.000Z. */
export const Timestamp = z.iso.datetime({ offset: true })

const isIanaZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}
export const Timezone = z.string().min(1).refine(isIanaZone, 'Must be a valid IANA timezone')

/** 0 = Sunday … 6 = Saturday. Unique, at least one day. */
export const TrainingDays = z
  .array(z.int().min(0).max(6))
  .min(1)
  .max(7)
  .refine((d) => new Set(d).size === d.length, 'Training days must be unique')

export const Score1to5 = z.int().min(1).max(5)
export const SleepHours = z.number().min(0).max(14).multipleOf(0.5)
/** Body details (§6.8), all optional and always metric. Never shared, never used in rules. */
export const HeightCm = z.int().min(100).max(250)
export const WeightKg = z.number().min(25).max(350).multipleOf(0.1)
export const BirthYear = z
  .int()
  .min(1925)
  .refine((y) => y <= new Date().getUTCFullYear() - 13, 'birthYear must be at least 13 years ago')
export const FitnessLevel = z.enum(['beginner', 'intermediate', 'advanced'])
export const Reps = z.int().min(0).max(500)
export const WeeklyGoal = z.int().min(1).max(7)
export const DailyGoal = z.int().min(1).max(30)
export const DurationSec = z
  .int()
  .min(0)
  .max(24 * 60 * 60)
export const Latitude = z.number().min(-90).max(90)
export const Longitude = z.number().min(-180).max(180)
export const AccuracyM = z.number().positive()
export const GroupName = z.string().trim().min(1).max(40)
export const DisplayName = z.string().trim().min(1).max(30)

/** Invite codes avoid lookalikes: no 0/O, 1/I/L. */
export const INVITE_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const InviteCode = z
  .string()
  .regex(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/, 'Invalid invite code')

export const GYM_RADIUS_M = 150
export const MAX_GROUP_MEMBERS = 20
export const REASON_MAX_LEN = 200
/** Still frame for face match: JPEG, at most 1 MB decoded (~1.37 MB base64). */
export const STILL_FRAME_MAX_BASE64 = Math.ceil((1024 * 1024 * 4) / 3)

// ---------- enums ----------

export const SessionStatus = z.enum(['done', 'shorter', 'skipped'])
export const Method = z.enum(['camera', 'timer', 'manual'])
export const Exercise = z.enum(['squat', 'pushup', 'curl'])
export const RiskLevel = z.enum(['insufficient_data', 'low', 'moderate', 'high'])
export const SuggestionType = z.enum([
  'restart_gradually',
  'lighter_or_rest',
  'shorter_workout',
  'move_day',
  'lower_target',
  'see_professional',
])
export const SuggestionResponse = z.enum(['pending', 'accepted', 'rejected'])
export const UnverifiedReason = z.enum([
  'no_face_enrolled',
  'liveness_failed',
  'face_mismatch',
  'tracking_lost',
  'second_person',
  'check_error',
  'no_consent',
  /** The face check was already used to verify another set. */
  'check_reused',
])
export const CheckInRejectReason = z.enum([
  'outside_radius',
  'low_accuracy',
  'already_checked_in_today',
])
export const ReasonPreset = z.enum(['no_time', 'tired', 'sick', 'pain_injury', 'other'])
/** Derived per planned day, never stored. */
export const DayOutcome = z.enum(['completed', 'missed', 'pending', 'rest'])

/** `reason` is a preset value or free text, max 200 chars. */
export const Reason = z.string().trim().min(1).max(REASON_MAX_LEN)

// ---------- entities (as stored; server-owned fields included) ----------

export const Profile = z.strictObject({
  userId: z.string().min(1),
  name: z.string().trim().min(1).max(60),
  trainingDays: TrainingDays,
  timezone: Timezone,
  gymLat: Latitude.optional(),
  gymLng: Longitude.optional(),
  gymRadiusM: z.number().positive().default(GYM_RADIUS_M),
  faceId: z.string().min(1).optional(),
  locationConsent: z.boolean(),
  faceConsent: z.boolean(),
  createdAt: Timestamp,
  heightCm: HeightCm.optional(),
  weightKg: WeightKg.optional(),
  birthYear: BirthYear.optional(),
  fitnessLevel: FitnessLevel.optional(),
  /** Seed/demo records only. */
  sample: z.literal(true).optional(),
})

/** One weigh-in per local date (§6.8); a new one for the same date replaces it. */
export const WeightEntry = z.strictObject({
  userId: z.string().min(1),
  localDate: LocalDate,
  weightKg: WeightKg,
  createdAt: Timestamp,
})

/** One exercise in the weekly plan (§6.9): sets × reps per training day. */
export const PlanItem = z.strictObject({
  exercise: Exercise,
  sets: z.int().min(1).max(10),
  reps: z.int().min(1).max(100),
})
/** 1–3 exercises, each at most once. */
export const Plan = z
  .array(PlanItem)
  .min(1)
  .max(3)
  .refine((p) => new Set(p.map((x) => x.exercise)).size === p.length, 'exercises must be unique')
/** Total planned sets per training day: what `dailyGoal` holds when a goal has a plan. */
export const plannedSets = (plan: { sets: number }[]): number =>
  plan.reduce((n, x) => n + x.sets, 0)

const goalShape = {
  weeklyGoal: WeeklyGoal,
  /** Derived as plannedSets(plan) when a plan is set; older goals hold a free value. */
  dailyGoal: DailyGoal,
  trainingDays: TrainingDays,
  /** Absent on goals stored before §6.9. */
  plan: Plan.optional(),
}
const weeklyGoalFits = (g: { weeklyGoal: number; trainingDays: number[] }) =>
  g.weeklyGoal <= g.trainingDays.length
const weeklyGoalMsg = {
  message: 'weeklyGoal must be ≤ number of training days',
  path: ['weeklyGoal'],
}

/** Append-only. The goal active on date D has the latest effectiveFrom ≤ D. */
export const Goal = z
  .strictObject({ userId: z.string().min(1), effectiveFrom: LocalDate, ...goalShape })
  .refine(weeklyGoalFits, weeklyGoalMsg)

export const WorkoutSet = z.strictObject({
  setId: z.string().min(1),
  sessionId: z.string().min(1),
  exercise: Exercise,
  reps: Reps,
  durationSec: DurationSec,
  restSec: DurationSec,
  corrected: z.boolean(),
  method: Method,
  /** Server-decided. */
  verified: z.boolean(),
  unverifiedReason: UnverifiedReason.optional(),
  /** Server-written: the FaceCheck that verified this set (one check verifies one set). */
  faceCheckId: z.string().min(1).optional(),
})

/** One session per user per local date (DynamoDB key enforces it). Sets are embedded. */
export const Session = z.strictObject({
  sessionId: z.string().min(1),
  userId: z.string().min(1),
  date: LocalDate,
  status: SessionStatus,
  /** Removed in §6.9: absent on new sessions, kept on older ones. No rule reads them. */
  energy: Score1to5.optional(),
  motivation: Score1to5.optional(),
  sleep: SleepHours,
  reason: Reason.optional(),
  durationSec: DurationSec,
  method: Method,
  checkInId: z.string().min(1).optional(),
  livenessPassed: z.boolean(),
  sets: z.array(WorkoutSet).max(100),
})

/** No raw coordinates are ever stored. */
export const CheckIn = z.strictObject({
  checkInId: z.string().min(1),
  userId: z.string().min(1),
  timestamp: Timestamp,
  /** Local date in the user's timezone; used for one-per-day and weekly cap. */
  localDate: LocalDate,
  distanceM: z.number().min(0),
  accuracyM: AccuracyM,
  confirmed: z.boolean(),
  notConfirmedReason: CheckInRejectReason.optional(),
  /** Missing = weather unknown. */
  feelsLikeC: z.number().optional(),
  rain: z.boolean().optional(),
  points: z.int().min(0),
})

export const Suggestion = z.strictObject({
  suggestionId: z.string().min(1),
  userId: z.string().min(1),
  date: LocalDate,
  type: SuggestionType,
  riskLevel: RiskLevel,
  reasons: z.array(z.string().min(1)),
  response: SuggestionResponse,
  /** lower_target: accepting writes a new Goal (effective today) with this weeklyGoal. */
  proposedWeeklyGoal: WeeklyGoal.optional(),
  /** move_day: the planned weekday (0 = Sun) that keeps being missed. */
  weekday: z.int().min(0).max(6).optional(),
})

export const Group = z.strictObject({
  groupId: z.string().min(1),
  name: GroupName,
  inviteCode: InviteCode,
  ownerId: z.string().min(1),
  createdAt: Timestamp,
  memberCount: z.int().min(0).max(MAX_GROUP_MEMBERS),
  sample: z.literal(true).optional(),
})

/** Cached leaderboard numbers on each membership. Only LeaderboardEntry values + freshness, nothing private. */
export const MemberStats = z.strictObject({
  streak: z.int().min(0),
  consistencyPct: z.number().min(0).max(100),
  determinationScore: z.int().min(0),
  /** Member's local date when computed; stale when != their local today. */
  computedOn: LocalDate,
  timezone: Timezone,
})

export const GroupMember = z.strictObject({
  groupId: z.string().min(1),
  userId: z.string().min(1),
  displayName: DisplayName,
  joinedAt: Timestamp,
  stats: MemberStats.optional(),
})

/** Server-side record of one face check: pass/fail only, never images or vectors. */
export const FaceCheck = z.strictObject({
  /** newDatedId(localDate); liveness sessions use `${localDate}_ls_${rekognitionSessionId}`. */
  checkId: z.string().min(1),
  userId: z.string().min(1),
  localDate: LocalDate,
  kind: z.enum(['liveness_session', 'liveness', 'still']),
  passed: z.boolean(),
  reason: UnverifiedReason.optional(),
})

/** The ONLY fields a leaderboard may expose (spec §4, §6.7). */
export const LeaderboardEntry = z.strictObject({
  displayName: DisplayName,
  streak: z.int().min(0),
  consistencyPct: z.number().min(0).max(100),
  determinationScore: z.int().min(0),
})

// ---------- client inputs (strict: server-owned keys like userId/verified/points are rejected) ----------

export const ProfileInput = z.strictObject({
  name: Profile.shape.name,
  trainingDays: TrainingDays,
  timezone: Timezone,
  locationConsent: z.boolean(),
  faceConsent: z.boolean(),
  heightCm: HeightCm.optional(),
  weightKg: WeightKg.optional(),
  birthYear: BirthYear.optional(),
  fitnessLevel: FitnessLevel.optional(),
})

export const WeightInput = z.strictObject({ localDate: LocalDate, weightKg: WeightKg })

/**
 * §6.9: the client sends the plan; the server derives dailyGoal = plannedSets(plan) and ignores a sent one.
 * shortcut: a pre-§6.9 client may still send dailyGoal without a plan; make plan required and drop
 * dailyGoal once the frontend sends plans everywhere.
 */
export const GoalInput = z
  .strictObject({
    weeklyGoal: WeeklyGoal,
    trainingDays: TrainingDays,
    plan: Plan.optional(),
    dailyGoal: DailyGoal.optional(),
  })
  .refine(weeklyGoalFits, weeklyGoalMsg)
  .refine((g) => g.plan !== undefined || g.dailyGoal !== undefined, {
    message: 'plan is required',
    path: ['plan'],
  })

export const GymInput = z.strictObject({ lat: Latitude, lng: Longitude, accuracyM: AccuracyM })
export const CheckInInput = GymInput

export const SetInput = z.strictObject({
  exercise: Exercise,
  reps: Reps,
  durationSec: DurationSec,
  restSec: DurationSec,
  corrected: z.boolean(),
  method: Method,
  /** Id of a server-side face check for this set; the server decides `verified`. */
  faceCheckId: z.string().min(1).optional(),
  /** On-device tracker result (spec §6.6): either makes the set unverified. */
  trackingIssue: z.enum(['tracking_lost', 'second_person']).optional(),
})

export const SessionInput = z.strictObject({
  date: LocalDate,
  status: SessionStatus,
  /** Removed in §6.9: absent on new sessions, kept on older ones. No rule reads them. */
  energy: Score1to5.optional(),
  motivation: Score1to5.optional(),
  sleep: SleepHours,
  reason: Reason.optional(),
  durationSec: DurationSec,
  method: Method,
  checkInId: z.string().min(1).optional(),
  sets: z.array(SetInput).max(100).default([]),
})

export const SuggestionResponseInput = z.strictObject({
  response: z.enum(['accepted', 'rejected']),
})
export const GroupCreateInput = z.strictObject({ name: GroupName, displayName: DisplayName })
export const GroupJoinInput = z.strictObject({ inviteCode: InviteCode, displayName: DisplayName })
export const StillFrameInput = z.strictObject({
  imageBase64: z
    .string()
    .min(1)
    .max(STILL_FRAME_MAX_BASE64)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Must be base64'),
})

// ---------- inferred types ----------

export type LocalDate = z.infer<typeof LocalDate>
export type SessionStatus = z.infer<typeof SessionStatus>
export type Method = z.infer<typeof Method>
export type Exercise = z.infer<typeof Exercise>
export type RiskLevel = z.infer<typeof RiskLevel>
export type SuggestionType = z.infer<typeof SuggestionType>
export type SuggestionResponse = z.infer<typeof SuggestionResponse>
export type UnverifiedReason = z.infer<typeof UnverifiedReason>
export type CheckInRejectReason = z.infer<typeof CheckInRejectReason>
export type ReasonPreset = z.infer<typeof ReasonPreset>
export type DayOutcome = z.infer<typeof DayOutcome>

export type Profile = z.infer<typeof Profile>
export type Goal = z.infer<typeof Goal>
export type WorkoutSet = z.infer<typeof WorkoutSet>
export type Session = z.infer<typeof Session>
export type CheckIn = z.infer<typeof CheckIn>
export type Suggestion = z.infer<typeof Suggestion>
export type Group = z.infer<typeof Group>
export type GroupMember = z.infer<typeof GroupMember>
export type MemberStats = z.infer<typeof MemberStats>
export type LeaderboardEntry = z.infer<typeof LeaderboardEntry>
export type FaceCheck = z.infer<typeof FaceCheck>
export type WeightEntry = z.infer<typeof WeightEntry>
export type WeightInput = z.infer<typeof WeightInput>
export type FitnessLevel = z.infer<typeof FitnessLevel>

export type ProfileInput = z.infer<typeof ProfileInput>
export type GoalInput = z.infer<typeof GoalInput>
export type PlanItem = z.infer<typeof PlanItem>
export type GymInput = z.infer<typeof GymInput>
export type CheckInInput = z.infer<typeof CheckInInput>
export type SetInput = z.infer<typeof SetInput>
export type SessionInput = z.infer<typeof SessionInput>
export type SuggestionResponseInput = z.infer<typeof SuggestionResponseInput>
export type GroupCreateInput = z.infer<typeof GroupCreateInput>
export type GroupJoinInput = z.infer<typeof GroupJoinInput>
export type StillFrameInput = z.infer<typeof StillFrameInput>

/** done and shorter both count as completed (verified or not). */
export const isCompleted = (s: Pick<Session, 'status'>): boolean => s.status !== 'skipped'
