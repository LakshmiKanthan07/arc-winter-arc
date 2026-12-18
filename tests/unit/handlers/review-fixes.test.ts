import { beforeEach, describe, expect, it } from 'vitest'
import { event, memoryRepo, parse, profile } from '../../../amplify/functions/_lib/testing'
import { makeGroupsHandler } from '../../../amplify/functions/groups/groups'
import { makeSessionsHandler } from '../../../amplify/functions/sessions/sessions'

// Review findings on main @e3b1d9b (docs/test-report.md Run 7). Black-box through the real handlers on
// one shared in-memory repo, so they survive backend refactors.
// `it.fails` = the bug is still present on this build: the test passes while the assertion fails, and
// turns red the moment backend's fix lands → then change `it.fails` to `it`.
const NOW = new Date('2026-12-17T06:00:00Z') // Thu 2026-12-17 in Asia/Kolkata
const log = (date: string, extra: Record<string, unknown> = {}) => ({
  date,
  status: 'done',
  energy: 4,
  motivation: 3,
  sleep: 7.5,
  durationSec: 1800,
  method: 'manual',
  ...extra,
})
const cameraSet = (faceCheckId: string) => ({
  exercise: 'squat',
  reps: 10,
  durationSec: 40,
  restSec: 60,
  corrected: false,
  method: 'camera',
  faceCheckId,
})

let repo: ReturnType<typeof memoryRepo>
let sessions: ReturnType<typeof makeSessionsHandler>
let groups: ReturnType<typeof makeGroupsHandler>
const passedCheck = (checkId: string, userId: string, localDate: string) =>
  repo.faceChecks.push({ checkId, userId, localDate, kind: 'still', passed: true })
const post = (sub: string, body: unknown) => sessions(event('POST /sessions', { sub, body }))

beforeEach(() => {
  repo = memoryRepo()
  for (const u of ['u1', 'u2']) {
    repo.profiles.set(u, profile(u, { faceId: `face-${u}`, trainingDays: [1, 2, 3, 4, 5] }))
    repo.goals.push({
      userId: u,
      effectiveFrom: '2026-11-01',
      weeklyGoal: 5,
      dailyGoal: 1,
      trainingDays: [1, 2, 3, 4, 5],
    })
  }
  sessions = makeSessionsHandler(repo, () => NOW)
  groups = makeGroupsHandler(repo, () => NOW)
})

describe('B1: one face check verifies one set (spec §6.6)', () => {
  it('control: a set with its own passed check is verified', async () => {
    passedCheck('fc1', 'u1', '2026-12-17')
    const res = parse(
      await post('u1', log('2026-12-17', { method: 'camera', sets: [cameraSet('fc1')] })),
    )
    expect(res.session.sets.map((s: { verified: boolean }) => s.verified)).toEqual([true])
  })

  it.fails('reusing one faceCheckId on 3 sets verifies at most 1 of them', async () => {
    passedCheck('fc1', 'u1', '2026-12-17')
    const res = parse(
      await post(
        'u1',
        log('2026-12-17', {
          method: 'camera',
          sets: [cameraSet('fc1'), cameraSet('fc1'), cameraSet('fc1')],
        }),
      ),
    )
    const verified = res.session.sets.filter((s: { verified: boolean }) => s.verified)
    expect(verified.length).toBeLessThanOrEqual(1)
  })

  it.fails('reusing a faceCheckId in a later POST does not verify again', async () => {
    passedCheck('fc1', 'u1', '2026-12-17')
    await post('u1', log('2026-12-17', { method: 'camera', sets: [cameraSet('fc1')] }))
    const res = parse(
      await post('u1', log('2026-12-17', { method: 'camera', sets: [cameraSet('fc1')] })),
    )
    expect(res.session.sets.map((s: { verified: boolean }) => s.verified)).toEqual([true, false])
  })
})

describe('B2: log only today or yesterday (default until the human decides)', () => {
  it('today → 201', async () => {
    expect((await post('u1', log('2026-12-17'))).statusCode).toBe(201)
  })
  it('yesterday → 201', async () => {
    expect((await post('u1', log('2026-12-16'))).statusCode).toBe(201)
  })
  it.fails('2 days ago → 400', async () => {
    expect((await post('u1', log('2026-12-15'))).statusCode).toBe(400)
  })
  it('tomorrow → 400 (already enforced)', async () => {
    expect((await post('u1', log('2026-12-18'))).statusCode).toBe(400)
  })
})

describe('B3: leaderboard streak and consistency count only verified sessions (spec §6.7, §3)', () => {
  const board = async () => {
    const g = parse(
      await groups(
        event('POST /groups', { sub: 'u1', body: { name: 'Crew', displayName: 'Verified' } }),
      ),
    ).group
    await groups(
      event('POST /groups/join', {
        sub: 'u2',
        body: { inviteCode: g.inviteCode, displayName: 'Manual' },
      }),
    )
    const res = await groups({
      ...event('GET /groups/{id}/leaderboard', { sub: 'u1', query: { metric: 'streak' } }),
      pathParameters: { id: g.groupId },
    })
    const entries = parse(res).entries as {
      displayName: string
      streak: number
      consistencyPct: number
    }[]
    return (name: string) => entries.find((e) => e.displayName === name)!
  }

  // Mon 12-14 … Wed 12-16 are planned; logged on each day "as of" that day.
  const days = ['2026-12-14', '2026-12-15', '2026-12-16']
  const logEachDay = async (user: string, verified: boolean) => {
    for (const d of days) {
      const at = new Date(`${d}T06:00:00Z`)
      const h = makeSessionsHandler(repo, () => at)
      if (verified) passedCheck(`fc-${user}-${d}`, user, d)
      const body = verified
        ? log(d, { method: 'camera', sets: [cameraSet(`fc-${user}-${d}`)] })
        : log(d)
      expect((await h(event('POST /sessions', { sub: user, body }))).statusCode).toBe(201)
    }
  }

  it('control: verified sessions on 3 planned days → streak 3', async () => {
    await logEachDay('u1', true)
    const row = await board()
    expect(row('Verified').streak).toBe(3)
  })

  it.fails('manual-only (unverified) sessions → streak 0 and consistency 0', async () => {
    await logEachDay('u2', false)
    const row = await board()
    expect(row('Manual')).toMatchObject({ streak: 0, consistencyPct: 0 })
  })
})
