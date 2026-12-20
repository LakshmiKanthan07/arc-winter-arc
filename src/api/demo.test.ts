import { expect, test } from 'vitest'
import { buildDemoData, DEMO_GROUP_ID, DEMO_USER_ID } from '../../shared/demo-data'
import { demoClient } from './demo'

const DAY = '2026-12-17'

test('§14 demo flow on the sample dataset: risk, accept, cold check-in, verified set, leaderboard', async () => {
  const api = demoClient({ delayMs: 0, today: () => DAY })

  // Step 2: high risk with transparent reasons and one suggestion.
  const ins = await api.getInsights()
  expect(ins.risk.level).toBe('high')
  expect(ins.risk.reasons.join(' ')).toMatch(/missed in a row/)
  expect(ins.suggestion).not.toBeNull()
  expect(ins.determination.weeklyCap).toBe(4)

  // Step 3: accepting is saved; a lower target becomes this week's goal (append-only history).
  await api.respondSuggestion(ins.suggestion!.suggestionId, 'accepted')
  const after = await api.getInsights()
  expect(after.suggestion?.response).toBe('accepted')
  expect(after.determination.weeklyCap).toBe(
    ins.suggestion!.type === 'lower_target' ? ins.suggestion!.proposedWeeklyGoal : 4,
  )
  await expect(api.respondSuggestion(ins.suggestion!.suggestionId, 'rejected')).rejects.toThrow()

  // Step 4: cold-morning check-in, base + cold + early.
  const c = await api.postCheckIn({ lat: 28.6, lng: 77.2, accuracyM: 20 })
  expect(c).toMatchObject({ confirmed: true, points: 30 })
  expect(c.breakdown).toMatchObject({ base: 10, cold: 15, early: 5, rain: 0 })
  expect((await api.postCheckIn({ lat: 28.6, lng: 77.2, accuracyM: 20 })).points).toBe(0)

  // Leaderboard before any verified set today: Arjun has no verified Determination.
  const before = await api.getLeaderboard(DEMO_GROUP_ID, 'determination')
  expect(before.entries.map((e) => e.displayName)).toHaveLength(4)
  expect(before.entries.find((e) => e.isMe)!.determinationScore).toBe(0)

  // Step 5: a camera-counted set with one person in view is verified.
  const set = {
    exercise: 'squat' as const,
    reps: 3,
    durationSec: 20,
    restSec: 0,
    corrected: false,
    method: 'camera' as const,
  }
  const s1 = await api.postSession({
    date: DAY,
    status: 'done',
    sleep: 7,
    durationSec: 20,
    method: 'camera',
    sets: [set],
  })
  expect(s1.sets[0]).toMatchObject({ verified: true })

  // Step 6: a teammate steps into view, so that set is saved unverified.
  const s2 = await api.postSession({
    date: DAY,
    status: 'done',
    sleep: 7,
    durationSec: 40,
    method: 'camera',
    sets: [{ ...set, trackingIssue: 'second_person' }],
  })
  expect(s2.sets.map((x) => x.verified)).toEqual([true, false])
  expect(s2.sets[1]).toMatchObject({ unverifiedReason: 'second_person' })

  // Step 7: the leaderboard updates: today's check-in now counts (a verified set that day).
  const now = await api.getLeaderboard(DEMO_GROUP_ID, 'determination')
  expect(now.entries.find((e) => e.isMe)!.determinationScore).toBe(30)
  expect(now.entries.every((e) => !('risk' in e) && !('reasons' in e))).toBe(true)
  expect((await api.getSessions())[0]!.date).toBe(DAY)
})

test('leaderboard tabs match the dataset’s cached member stats (backend memberStats)', async () => {
  const api = demoClient({ delayMs: 0, today: () => DAY })
  const cached = buildDemoData(DAY).members
  for (const metric of ['streak', 'consistency', 'determination'] as const) {
    const b = await api.getLeaderboard(DEMO_GROUP_ID, metric)
    for (const e of b.entries) {
      const m = cached.find((x) => x.displayName === e.displayName)!
      expect([e.streak, e.consistencyPct, e.determinationScore]).toEqual([
        m.stats!.streak,
        m.stats!.consistencyPct,
        m.stats!.determinationScore,
      ])
    }
    expect(b.entries.map((e) => e.rank)).toEqual([1, 2, 3, 4])
  }
  expect((await api.listGroups())[0]).toMatchObject({ groupId: DEMO_GROUP_ID })
})

test('§14 step 3: the sample user is offered lower_target 2 and accepting lowers the goal', async () => {
  const api = demoClient({ delayMs: 0, today: () => DAY })
  const sg = (await api.getInsights()).suggestion!
  expect(sg).toMatchObject({ type: 'lower_target', proposedWeeklyGoal: 2 })
  await api.respondSuggestion(sg.suggestionId, 'accepted')
  expect((await api.getInsights()).determination.weeklyCap).toBe(2)
})

test('accepting a lower target appends a goal and lowers weeklyCap', async () => {
  // Arjun's latest session with normal energy and sleep, so the completion rule decides.
  const data = buildDemoData(DAY)
  data.sessions = data.sessions.map((x) =>
    x.userId === DEMO_USER_ID ? { ...x, energy: 4, sleep: 7.5 } : x,
  )
  const api = demoClient({ delayMs: 0, today: () => DAY, data })
  const sg = (await api.getInsights()).suggestion!
  expect(sg.type).toBe('lower_target')
  await api.respondSuggestion(sg.suggestionId, 'accepted')
  expect((await api.getInsights()).determination.weeklyCap).toBe(sg.proposedWeeklyGoal)
})

test('demo recap uses the shared seasonRecap rule over the sample season', async () => {
  const api = demoClient({ delayMs: 0, today: () => '2026-12-17' })
  const r = await api.getRecap()
  expect(r.today).toBe('2026-12-17')
  expect(r.badges.map((b) => b.id)).toEqual([
    'first_session',
    'first_verified_set',
    'first_cold_checkin',
    'four_week_streak',
    'comeback',
  ])
  expect(r.sessions).toBeGreaterThan(0)
  // Same counting as Home: the recap's current streak matches insights for the same day.
  expect(r.currentStreak).toBe((await api.getInsights()).streak)
})

test('demo Arjun has §6.8 body details, a BMI and weekly weigh-ins (private, own data only)', async () => {
  const api = demoClient({ delayMs: 0 })
  const p = await api.getProfile()
  expect(p).toMatchObject({ heightCm: 175, birthYear: 1999, fitnessLevel: 'intermediate' })
  expect(p.bmi).toBeGreaterThan(0)
  const w = await api.getWeights()
  expect(w.length).toBeGreaterThan(1)
  expect(w.map((x) => x.date)).toEqual([...w.map((x) => x.date)].sort())
  const board = JSON.stringify(
    await api.getLeaderboard((await api.listGroups())[0]!.groupId, 'streak'),
  )
  expect(board).not.toMatch(/weight|height|birthYear|fitness|bmi/i)
})

test('done and shorter need a camera set that day; a saved one counts, and skipped needs none', async () => {
  const api = demoClient({ delayMs: 0, today: () => DAY })
  const log = { date: DAY, sleep: 7, durationSec: 0, method: 'camera' as const, sets: [] }
  for (const status of ['done', 'shorter'] as const)
    await expect(api.postSession({ ...log, status })).rejects.toMatchObject({
      status: 400,
      code: 'camera_set_required',
    })
  await api.postSession({ ...log, status: 'skipped' })
  // A day in the sample dataset that already has camera sets can be updated without new ones.
  const done = (await api.getSessions()).find((x) => x.sets.length > 0)!
  const again = await api.postSession({ ...log, date: done.date, status: 'shorter' })
  expect(again.sets).toHaveLength(done.sets.length)
})
