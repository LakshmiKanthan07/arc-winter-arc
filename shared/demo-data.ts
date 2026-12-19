// SAMPLE DATA for the spec §14 demo. Pure and deterministic: no SDK, no I/O, no randomness.
// One source for both the frontend mock adapter and scripts/seed-demo.ts, so they can't drift.
// Numbers (points, streak, consistency, Determination) come from shared/rules, never hand-typed.
import { addDays, daysBetween, weekStart, weekdayOf } from './rules/dates'
import { summarise } from './rules/insights'
import { determinationPoints } from './rules/score'
import { plannedSets } from './types'
import type {
  CheckIn,
  Goal,
  Group,
  GroupMember,
  MemberStats,
  Profile,
  PlanItem,
  Session,
  WeightEntry,
  WorkoutSet,
} from './types'

export interface DemoData {
  profiles: Profile[]
  goals: Goal[]
  sessions: Session[]
  checkIns: CheckIn[]
  group: Group
  members: GroupMember[]
  /** Arjun's weekly weigh-ins (§6.8), oldest first. */
  weights: WeightEntry[]
}

export const DEMO_USER_ID = 'sample-user-arjun'
export const DEMO_GROUP_ID = 'sample-group-winter'
export const DEMO_INVITE_CODE = 'WNTR26'
export const DEMO_TIMEZONE = 'Asia/Kolkata'
const WEEKS = 7
/**
 * Arjun's sessions per week, oldest first: usual 4, then falling to 1. The last two weeks give
 * ≤ 2 completed in the 14-day risk window, so pickSuggestion proposes lower_target = 2 (§14 step 3)
 * and the misses are too broad for move_day.
 */
const ARJUN_WEEKS = [4, 4, 4, 4, 2, 1, 1]

/** Small neutral fluctuations around 72 kg; no trend, no target (§6.8). */
const DEMO_WEIGHTS_KG = [72.4, 72.1, 72.6, 71.9, 72.3, 72.0]

const at = (date: string, hhmm: string): string => `${date}T${hhmm}:00.000+05:30`

interface Person {
  userId: string
  name: string
  trainingDays: number[]
  /** Planned days (0-based, oldest first) the person skips. */
  skip: (plannedIndex: number, date: string) => boolean
  /** Weekly plan (§6.9): sets × reps per training day. Sessions log these, last set a rep short. */
  plan: PlanItem[]
  /** Their usual check-in: local time and feels-like °C (varies the Determination numbers). */
  checkIn: { hhmm: string; feelsLikeC: number }
}

const people = (today: string, demoUserId: string): Person[] => {
  const start = addDays(today, -WEEKS * 7)
  const done = ARJUN_WEEKS.map(() => 0)
  return [
    {
      // Does the first N planned days of each week (ARJUN_WEEKS) → HIGH risk, 3 misses in a row.
      userId: demoUserId,
      name: 'Sample: Arjun',
      trainingDays: [1, 2, 4, 6],
      skip: (_i, date) => {
        const w = Math.floor(daysBetween(start, date) / 7)
        if (done[w]! >= ARJUN_WEEKS[w]!) return true
        done[w]!++
        return false
      },
      plan: [
        { exercise: 'squat', sets: 3, reps: 12 },
        { exercise: 'pushup', sets: 3, reps: 10 },
        { exercise: 'curl', sets: 2, reps: 12 },
      ],
      // §14 step 4: cold morning, before 8 am.
      checkIn: { hhmm: '06:45', feelsLikeC: 8 },
    },
    {
      userId: 'sample-friend-1',
      plan: [{ exercise: 'squat', sets: 3, reps: 12 }],
      name: 'Sample: Kabir',
      trainingDays: [1, 3, 5],
      skip: () => false,
      checkIn: { hhmm: '06:30', feelsLikeC: 6 },
    },
    {
      userId: 'sample-friend-2',
      plan: [{ exercise: 'squat', sets: 3, reps: 12 }],
      name: 'Sample: Meera',
      trainingDays: [0, 2, 4, 6],
      skip: (i) => i % 5 === 4,
      checkIn: { hhmm: '07:15', feelsLikeC: 12 },
    },
    {
      userId: 'sample-friend-3',
      plan: [{ exercise: 'squat', sets: 3, reps: 12 }],
      name: 'Sample: Dev',
      trainingDays: [1, 4, 6],
      skip: (i) => i % 3 === 2,
      checkIn: { hhmm: '18:30', feelsLikeC: 17 },
    },
  ]
}

/**
 * Six weeks of sample history. `today` is the local date (Asia/Kolkata).
 * Arjun's history ends yesterday (today is pending); friends already trained this morning.
 */
export function buildDemoData(
  today: string,
  /** Put Arjun's records under this id, e.g. a sandbox Cognito sub. Friends stay sample users. */
  demoUserId: string = DEMO_USER_ID,
): DemoData {
  const start = addDays(today, -WEEKS * 7)
  const createdAt = at(start, '09:00')
  const data: DemoData = {
    profiles: [],
    goals: [],
    sessions: [],
    checkIns: [],
    group: {
      groupId: DEMO_GROUP_ID,
      name: 'Winter Arc Crew (sample)',
      inviteCode: DEMO_INVITE_CODE,
      ownerId: demoUserId,
      createdAt,
      memberCount: 0,
      sample: true,
    },
    members: [],
    weights: [],
  }

  for (const p of people(today, demoUserId)) {
    const isDemoUser = p.userId === demoUserId
    const weeklyGoal = p.trainingDays.length
    data.profiles.push({
      userId: p.userId,
      name: p.name,
      trainingDays: p.trainingDays,
      timezone: DEMO_TIMEZONE,
      gymLat: 28.6139,
      gymLng: 77.209,
      gymRadiusM: 150,
      locationConsent: true,
      faceConsent: true,
      createdAt,
      // §6.8 body details on Arjun only, so demo mode shows BMI and the weight chart.
      ...(isDemoUser && {
        heightCm: 175,
        weightKg: DEMO_WEIGHTS_KG.at(-1)!,
        birthYear: 1999,
        fitnessLevel: 'intermediate' as const,
      }),
      sample: true,
    })
    if (isDemoUser) {
      data.weights = DEMO_WEIGHTS_KG.map((weightKg, i) => {
        const localDate = addDays(today, -1 - 7 * (DEMO_WEIGHTS_KG.length - 1 - i))
        return { userId: p.userId, localDate, weightKg, createdAt: at(localDate, '07:05') }
      })
    }
    data.goals.push({
      userId: p.userId,
      effectiveFrom: start,
      weeklyGoal,
      dailyGoal: plannedSets(p.plan),
      trainingDays: p.trainingDays,
      plan: p.plan,
    })

    let planned = 0
    const days = WEEKS * 7 + (isDemoUser ? 0 : 1)
    for (let day = 0; day < days; day++) {
      const date = addDays(start, day)
      if (!p.trainingDays.includes(weekdayOf(date))) continue
      if (p.skip(planned++, date)) continue
      const week = Math.min(Math.floor(day / 7), WEEKS - 1)
      const sessionId = `sample-session-${p.userId}-${date}`
      // §14 step 5: Arjun's one latest-week session is a cold-morning, face-verified camera workout.
      const showcase = isDemoUser && week === WEEKS - 1
      const verifiedRun = !isDemoUser || showcase
      const checkInId = verifiedRun ? `${date}_sample-${p.userId}` : undefined
      // §14 step 6: a teammate's latest-week set failed the face check and stays unverified.
      const teammateMismatch = p.userId === 'sample-friend-1' && week === WEEKS - 1
      const planSets = p.plan.flatMap((x) =>
        Array.from({ length: x.sets }, (_, i) => ({
          exercise: x.exercise,
          reps: x.reps - (i === x.sets - 1 ? 1 : 0),
        })),
      )
      const sets: WorkoutSet[] = planSets.map(({ exercise, reps }, s) => {
        const mismatch = teammateMismatch && s === 2
        return {
          setId: `${sessionId}-set-${s + 1}`,
          sessionId,
          exercise,
          reps,
          durationSec: 40,
          restSec: 90,
          corrected: false,
          method: verifiedRun ? 'camera' : 'manual',
          verified: verifiedRun && !mismatch,
          ...(verifiedRun && !mismatch ? { faceCheckId: `${date}_sample-face-${s + 1}` } : {}),
          ...(mismatch ? { unverifiedReason: 'face_mismatch' as const } : {}),
        }
      })
      data.sessions.push({
        sessionId,
        userId: p.userId,
        date,
        status: day % 9 === 4 ? 'shorter' : 'done',
        // §6.9: no energy or motivation. Sleep stays ≥ 6 h, so lighter_or_rest doesn't outrank lower_target.
        sleep: isDemoUser && week >= WEEKS - 2 ? 6.5 : 7.5,
        durationSec: 2400,
        method: verifiedRun ? 'camera' : 'manual',
        checkInId,
        livenessPassed: verifiedRun,
        sets,
      })
      if (checkInId) {
        const monday = weekStart(date)
        const before = data.checkIns.filter(
          (c) => c.userId === p.userId && c.localDate >= monday && c.points > 0,
        ).length
        const { points } = determinationPoints({
          feelsLikeC: p.checkIn.feelsLikeC,
          rain: false,
          localHour: Number(p.checkIn.hhmm.slice(0, 2)),
          weatherOk: true,
          confirmedThisWeekBefore: before,
          weeklyGoal,
        })
        data.checkIns.push({
          checkInId,
          userId: p.userId,
          timestamp: at(date, p.checkIn.hhmm),
          localDate: date,
          distanceM: 40,
          accuracyM: 20,
          confirmed: true,
          feelsLikeC: p.checkIn.feelsLikeC,
          rain: false,
          points,
        })
      }
    }
  }

  // Leaderboard cache, computed exactly as the backend's memberStats() does.
  data.members = data.profiles.map((p) => {
    const s = demoSummary(data, p.userId, today, true)
    const stats: MemberStats = {
      streak: s.streak,
      consistencyPct: s.consistencyPct,
      determinationScore: s.determination.weekVerifiedPoints,
      computedOn: today,
      timezone: DEMO_TIMEZONE,
    }
    return {
      groupId: DEMO_GROUP_ID,
      userId: p.userId,
      displayName: p.name,
      joinedAt: createdAt,
      stats,
    }
  })
  data.group.memberCount = data.members.length
  return data
}

/**
 * The summary GET /insights would return for one sample user (same inputs as the backend's
 * loadSummary). `verifiedOnly` = leaderboard view: only sessions with a face-verified set.
 */
export function demoSummary(d: DemoData, userId: string, today: string, verifiedOnly = false) {
  const own = <T extends { userId: string }>(xs: T[]) => xs.filter((x) => x.userId === userId)
  const profile = d.profiles.find((p) => p.userId === userId)
  if (!profile) throw new Error(`unknown sample user: ${userId}`)
  const from = addDays(today, -48)
  const monday = weekStart(today)
  return summarise({
    today,
    startDate: profile.createdAt.slice(0, 10),
    goals: own(d.goals),
    fallbackTrainingDays: profile.trainingDays,
    sessions: own(d.sessions).filter(
      (s) => s.date >= from && s.date <= today && (!verifiedOnly || s.sets.some((x) => x.verified)),
    ),
    checkIns: own(d.checkIns).filter((c) => c.localDate >= monday && c.localDate <= today),
  })
}
