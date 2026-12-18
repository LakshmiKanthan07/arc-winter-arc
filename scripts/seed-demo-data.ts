// SAMPLE DATA (spec §14). Pure and deterministic: no SDK, no I/O, no randomness.
// Import from the frontend / tests as mock data: `buildDemoData('2026-12-17')`.
import type {
  CheckIn,
  Goal,
  Group,
  GroupMember,
  Profile,
  Session,
  WorkoutSet,
} from '../shared/types'

export interface DemoData {
  profiles: Profile[]
  goals: Goal[]
  sessions: Session[]
  checkIns: CheckIn[]
  group: Group
  members: GroupMember[]
}

export const DEMO_USER_ID = 'sample-user-aria'
export const DEMO_GROUP_ID = 'sample-group-winter'
export const DEMO_INVITE_CODE = 'WNTR26'
const WEEKS = 6

const addDays = (date: string, n: number): string => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const weekday = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay()
const at = (date: string, hhmm: string): string => `${date}T${hhmm}:00.000+05:30`

interface Person {
  userId: string
  name: string
  trainingDays: number[]
  /** Planned days (0-based, oldest first) the person skips. */
  skip: (plannedIndex: number, date: string) => boolean
}

const people = (today: string): Person[] => {
  const lastWeekStart = addDays(today, -7)
  let lastWeekCount = 0
  return [
    {
      // Usual 4/week, then only the first planned day of the latest week → high risk (3 misses in a row).
      userId: DEMO_USER_ID,
      name: 'Aria (sample)',
      trainingDays: [1, 2, 4, 6],
      skip: (_i, date) => date >= lastWeekStart && lastWeekCount++ > 0,
    },
    {
      userId: 'sample-friend-1',
      name: 'Kabir (sample)',
      trainingDays: [1, 3, 5],
      skip: () => false,
    },
    {
      userId: 'sample-friend-2',
      name: 'Meera (sample)',
      trainingDays: [0, 2, 4, 6],
      skip: (i) => i % 5 === 4,
    },
    {
      userId: 'sample-friend-3',
      name: 'Dev (sample)',
      trainingDays: [1, 4],
      skip: (i) => i % 3 === 2,
    },
  ]
}

/** 6 weeks of sample history ending yesterday (`today` is the user's local date). */
export function buildDemoData(today: string): DemoData {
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
      ownerId: DEMO_USER_ID,
      createdAt,
      memberCount: 0,
      sample: true,
    },
    members: [],
  }

  for (const p of people(today)) {
    const isDemoUser = p.userId === DEMO_USER_ID
    data.profiles.push({
      userId: p.userId,
      name: p.name,
      trainingDays: p.trainingDays,
      timezone: 'Asia/Kolkata',
      gymLat: 28.6139,
      gymLng: 77.209,
      gymRadiusM: 150,
      locationConsent: true,
      faceConsent: false,
      createdAt,
      sample: true,
    })
    data.goals.push({
      userId: p.userId,
      effectiveFrom: start,
      weeklyGoal: p.trainingDays.length,
      dailyGoal: 3,
      trainingDays: p.trainingDays,
    })
    data.members.push({
      groupId: DEMO_GROUP_ID,
      userId: p.userId,
      displayName: p.name,
      joinedAt: createdAt,
    })

    let planned = 0
    for (let day = 0; day < WEEKS * 7; day++) {
      const date = addDays(start, day)
      if (!p.trainingDays.includes(weekday(date))) continue
      if (p.skip(planned++, date)) continue
      const week = Math.floor(day / 7)
      const sessionId = `sample-session-${p.userId}-${date}`
      // §14 demo: the demo user's one session in the latest week is a cold-morning, face-verified camera workout.
      const showcase = isDemoUser && week === WEEKS - 1
      const verifiedRun = !isDemoUser || showcase
      const checkInId = verifiedRun ? `${date}_sample-${p.userId}` : undefined
      // Demo user's motivation drifts down over the last weeks; friends hold steady.
      const motivation = isDemoUser ? Math.max(1, 5 - Math.max(0, week - 2)) : 4
      // §14 step 6: a teammate's latest-week set failed the face check and stays unverified.
      const teammateMismatch = p.userId === 'sample-friend-1' && week === WEEKS - 1
      const sets: WorkoutSet[] = Array.from({ length: 3 }, (_, s) => {
        const mismatch = teammateMismatch && s === 2
        return {
          setId: `${sessionId}-set-${s + 1}`,
          sessionId,
          exercise: 'squat',
          reps: 10 + week,
          durationSec: 40,
          restSec: 90,
          corrected: false,
          method: verifiedRun ? 'camera' : 'manual',
          verified: verifiedRun && !mismatch,
          ...(mismatch ? { unverifiedReason: 'face_mismatch' as const } : {}),
        }
      })
      data.sessions.push({
        sessionId,
        userId: p.userId,
        date,
        status: day % 9 === 4 ? 'shorter' : 'done',
        energy: isDemoUser && week >= WEEKS - 1 ? 2 : 4,
        motivation,
        sleep: isDemoUser && week >= WEEKS - 1 ? 5.5 : 7.5,
        durationSec: 2400,
        method: verifiedRun ? 'camera' : 'manual',
        checkInId,
        livenessPassed: verifiedRun,
        sets,
      })
      if (checkInId) {
        data.checkIns.push({
          checkInId,
          userId: p.userId,
          timestamp: at(date, showcase ? '06:45' : '07:30'),
          localDate: date,
          distanceM: 40,
          accuracyM: 20,
          confirmed: true,
          feelsLikeC: showcase ? 4 : 9,
          rain: false,
          points: 30, // base 10 + feels-like <10 °C 15 + before 08:00 5
        })
      }
    }
  }
  data.group.memberCount = data.members.length
  return data
}
