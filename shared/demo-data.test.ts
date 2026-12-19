import { describe, expect, it } from 'vitest'
import { addDays } from './rules/dates'
import { pickSuggestion } from './rules/suggestion'
import { DEMO_USER_ID, buildDemoData, demoSummary } from './demo-data'
import {
  CheckIn,
  Goal,
  Group,
  GroupMember,
  Profile,
  Session,
  WeightEntry,
  plannedSets,
} from './types'

const today = '2026-12-17'
const d = buildDemoData(today)
const friends = d.profiles.filter((p) => p.userId !== DEMO_USER_ID)

describe('buildDemoData', () => {
  it('is deterministic', () => {
    expect(buildDemoData(today)).toEqual(d)
  })

  it('every record matches the shared schemas and is labelled sample', () => {
    d.profiles.forEach((p) => {
      expect(Profile.parse(p).sample).toBe(true)
      expect(p.name).toMatch(/^Sample: /)
    })
    d.goals.forEach((g) => Goal.parse(g))
    d.sessions.forEach((s) => Session.parse(s))
    d.checkIns.forEach((c) => CheckIn.parse(c))
    expect(Group.parse(d.group).sample).toBe(true)
    d.members.forEach((m) => GroupMember.parse(m))
  })

  it('Sample: Arjun does a usual 4 sessions a week, falling to 1', () => {
    expect(d.profiles.find((p) => p.userId === DEMO_USER_ID)?.name).toBe('Sample: Arjun')
    const mine = d.sessions.filter((s) => s.userId === DEMO_USER_ID)
    const perWeek = Array.from({ length: 7 }, (_, w) => {
      const from = addDays(today, -49 + w * 7)
      const to = addDays(from, 6)
      return mine.filter((s) => s.date >= from && s.date <= to).length
    })
    expect(perWeek).toEqual([4, 4, 4, 4, 2, 1, 1])
    expect(mine.every((s) => s.date < today)).toBe(true)
  })

  // Any demo day of the week must give the §14 story.
  it.each(Array.from({ length: 7 }, (_, i) => addDays(today, i)))(
    'GET /insights for Arjun is HIGH risk with reasons (today=%s)',
    (day) => {
      const s = demoSummary(buildDemoData(day), DEMO_USER_ID, day)
      expect(s.risk.level).toBe('high')
      expect(s.risk.reasons).toContain('3 planned sessions missed in a row')
    },
  )

  it.each(Array.from({ length: 7 }, (_, i) => addDays(today, i)))(
    '§14 step 3: the one suggestion is a 2-session weekly target (today=%s)',
    (day) => {
      const s = demoSummary(buildDemoData(day), DEMO_USER_ID, day)
      expect(pickSuggestion(s.suggestionInput)).toMatchObject({
        type: 'lower_target',
        proposedGoal: { weeklyGoal: 2 },
      })
    },
  )

  it('has 3 sample friends in one group with Arjun', () => {
    expect(friends).toHaveLength(3)
    expect(d.members).toHaveLength(4)
    expect(d.group.memberCount).toBe(4)
  })

  it.each(Array.from({ length: 7 }, (_, i) => addDays(today, i)))(
    'friends have varied leaderboard stats matching the rules (today=%s)',
    (day) => {
      const data = buildDemoData(day)
      const stats = data.members.filter((m) => m.userId !== DEMO_USER_ID).map((m) => m.stats!)
      for (const key of ['streak', 'consistencyPct', 'determinationScore'] as const) {
        expect(new Set(stats.map((s) => s[key])).size, key).toBeGreaterThan(1)
      }
      for (const m of data.members) {
        const s = demoSummary(data, m.userId, day, true)
        expect(m.stats).toMatchObject({
          streak: s.streak,
          consistencyPct: s.consistencyPct,
          determinationScore: s.determination.weekVerifiedPoints,
          computedOn: day,
        })
      }
    },
  )

  it('stores no raw coordinates on check-ins', () => {
    d.checkIns.forEach((c) => {
      expect(c).not.toHaveProperty('lat')
      expect(c).not.toHaveProperty('lng')
    })
  })

  it('§14 demo: one cold-morning confirmed check-in with face-verified camera squats for Arjun', () => {
    const mine = d.checkIns.filter((c) => c.userId === DEMO_USER_ID)
    expect(mine).toHaveLength(1)
    const [c] = mine
    expect(c).toMatchObject({ confirmed: true, rain: false, feelsLikeC: 8, points: 30 })
    expect(c.timestamp.slice(11, 16) < '08:00').toBe(true)
    const session = d.sessions.find((s) => s.checkInId === c.checkInId)
    expect(session?.livenessPassed).toBe(true)
    expect(session?.sets.every((s) => s.verified && s.method === 'camera' && s.faceCheckId)).toBe(
      true,
    )
    expect(session?.sets.some((s) => s.exercise === 'squat')).toBe(true)
    // Older history stays manual and unverified.
    const older = d.sessions.filter((s) => s.userId === DEMO_USER_ID && s !== session)
    expect(older.every((s) => s.sets.every((x) => !x.verified))).toBe(true)
  })

  it('§14 demo: a teammate has an unverified set with a reason', () => {
    const unverified = d.sessions
      .filter((s) => s.userId !== DEMO_USER_ID)
      .flatMap((s) => s.sets)
      .filter((x) => !x.verified)
    expect(unverified.length).toBeGreaterThan(0)
    expect(unverified.every((x) => x.unverifiedReason === 'face_mismatch')).toBe(true)
  })
  it('§6.8: Arjun has body details and 6 weekly weigh-ins; friends have none', () => {
    const arjun = d.profiles.find((p) => p.userId === DEMO_USER_ID)!
    expect(arjun).toMatchObject({ heightCm: 175, birthYear: 1999, fitnessLevel: 'intermediate' })
    expect(arjun.weightKg).toBeCloseTo(72, 0)
    expect(d.weights).toHaveLength(6)
    d.weights.forEach((w) => {
      WeightEntry.parse(w)
      expect(w.userId).toBe(DEMO_USER_ID)
    })
    const dates = d.weights.map((w) => w.localDate)
    expect(dates).toEqual([...dates].sort())
    expect(new Set(dates).size).toBe(6)
    expect(dates.at(-1)! < today).toBe(true)
    expect(arjun.weightKg).toBe(d.weights.at(-1)!.weightKg)
    friends.forEach((f) => expect(f).not.toHaveProperty('heightCm'))
  })
  it('§6.9: every goal has a plan, dailyGoal = planned sets, and sessions follow it without energy/motivation', () => {
    const arjunGoal = d.goals.find((g) => g.userId === DEMO_USER_ID)!
    expect(arjunGoal.plan).toEqual([
      { exercise: 'squat', sets: 3, reps: 12 },
      { exercise: 'pushup', sets: 3, reps: 10 },
      { exercise: 'curl', sets: 2, reps: 12 },
    ])
    for (const g of d.goals) expect(g.dailyGoal).toBe(plannedSets(g.plan!))
    for (const s of d.sessions) {
      expect(s).not.toHaveProperty('energy')
      expect(s).not.toHaveProperty('motivation')
      const plan = d.goals.find((g) => g.userId === s.userId)!.plan!
      for (const item of plan) {
        const done = s.sets.filter((x) => x.exercise === item.exercise)
        expect(done).toHaveLength(item.sets)
        done.forEach((x) => expect(Math.abs(x.reps - item.reps)).toBeLessThanOrEqual(1))
      }
    }
  })
})
