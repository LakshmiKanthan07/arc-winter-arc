import { beforeEach, describe, expect, it } from 'vitest'
import type { Session, Suggestion } from '../../../shared/types'
import { addDays, weekdayOf } from '../../../shared/rules/dates'
import { event, memoryRepo, parse, profile } from '../_lib/testing'
import { makeInsightsHandler } from './insights'

const NOW = new Date('2026-12-17T06:00:00Z') // Thu 2026-12-17 in Kolkata
let repo: ReturnType<typeof memoryRepo>
let handler: ReturnType<typeof makeInsightsHandler>
let n = 0

const session = (userId: string, date: string): Session => ({
  sessionId: date,
  userId,
  date,
  status: 'done',
  energy: 4,
  motivation: 4,
  sleep: 8,
  durationSec: 0,
  method: 'manual',
  livenessPassed: false,
  sets: [],
})

/** The demo user: Mon/Tue/Thu/Fri, 4 a week, until 12-03; then one session. */
const seedDemo = (userId = 'u1') => {
  repo.profiles.set(
    userId,
    profile(userId, { trainingDays: [1, 2, 4, 5], createdAt: '2026-10-01T00:00:00.000Z' }),
  )
  repo.goals.push({
    userId,
    effectiveFrom: '2026-10-01',
    weeklyGoal: 4,
    dailyGoal: 3,
    trainingDays: [1, 2, 4, 5],
  })
  for (let d = '2026-10-01'; d < '2026-12-03'; d = addDays(d, 1))
    if ([1, 2, 4, 5].includes(weekdayOf(d))) repo.sessions.push(session(userId, d))
  repo.sessions.push(session(userId, '2026-12-08'))
}

beforeEach(() => {
  repo = memoryRepo()
  handler = makeInsightsHandler(
    repo,
    (d) => `${d}_${++n}`,
    () => NOW,
  )
})

describe('GET /insights', () => {
  it('401 without a sub; 409 without a profile', async () => {
    expect((await handler(event('GET /insights'))).statusCode).toBe(401)
    expect(parse(await handler(event('GET /insights', { sub: 'u1' }))).error.code).toBe(
      'profile_required',
    )
  })

  it('demo user: high risk with reasons, one stored lower_target suggestion to 2/week', async () => {
    seedDemo()
    const out = parse(await handler(event('GET /insights', { sub: 'u1' })))
    expect(out.risk.level).toBe('high')
    expect(out.risk.reasons.length).toBeGreaterThan(0)
    expect(out.suggestion).toMatchObject({
      type: 'lower_target',
      proposedWeeklyGoal: 2,
      response: 'pending',
      riskLevel: 'high',
    })
    expect(out.suggestion).not.toHaveProperty('userId')
    expect(out.week).toHaveLength(7)
    expect(out.progress).toHaveLength(6)
    expect(repo.suggestions).toHaveLength(1)
  })

  it('returns the same suggestion all day instead of creating new ones', async () => {
    seedDemo()
    const a = parse(await handler(event('GET /insights', { sub: 'u1' }))).suggestion
    const b = parse(await handler(event('GET /insights', { sub: 'u1' }))).suggestion
    expect(b.suggestionId).toBe(a.suggestionId)
    expect(repo.suggestions).toHaveLength(1)
  })

  it('pain reason → see_professional, whatever else fired', async () => {
    seedDemo()
    repo.sessions.push({ ...session('u1', '2026-12-16'), reason: 'pain_injury: knee', energy: 1 })
    expect(parse(await handler(event('GET /insights', { sub: 'u1' }))).suggestion.type).toBe(
      'see_professional',
    )
  })

  it('only the caller’s records shape the result', async () => {
    seedDemo('u2')
    repo.profiles.set('u1', profile('u1', { createdAt: '2026-10-01T00:00:00.000Z' }))
    const out = parse(await handler(event('GET /insights', { sub: 'u1' })))
    expect(out.risk.completedDays).toBe(0)
    expect(JSON.stringify(out)).not.toMatch(/u2/)
  })
})

describe('POST /suggestions/{id}/response', () => {
  const respond = (sub: string | undefined, id: string, body: unknown) =>
    handler({
      ...event('POST /suggestions/{id}/response', { ...(sub && { sub }), body }),
      pathParameters: { id },
    })

  it('accepting lower_target writes a NEW goal effective today; past goal kept', async () => {
    seedDemo()
    const sg = parse(await handler(event('GET /insights', { sub: 'u1' }))).suggestion
    const res = await respond('u1', sg.suggestionId, { response: 'accepted' })
    expect(res.statusCode).toBe(200)
    expect(parse(res)).toMatchObject({
      suggestion: { response: 'accepted' },
      goal: {
        effectiveFrom: '2026-12-17',
        weeklyGoal: 2,
        dailyGoal: 3,
        trainingDays: [1, 2, 4, 5],
      },
    })
    expect(repo.goals.filter((g) => g.userId === 'u1').map((g) => g.effectiveFrom)).toEqual([
      '2026-10-01',
      '2026-12-17',
    ])
  })

  it('rejecting writes no goal; answering twice → 409', async () => {
    seedDemo()
    const sg = parse(await handler(event('GET /insights', { sub: 'u1' }))).suggestion
    expect(parse(await respond('u1', sg.suggestionId, { response: 'rejected' })).goal).toBeNull()
    expect(parse(await respond('u1', sg.suggestionId, { response: 'accepted' })).error.code).toBe(
      'already_answered',
    )
    expect(repo.goals.filter((g) => g.userId === 'u1')).toHaveLength(1)
  })

  it('another user’s suggestion → 404, untouched', async () => {
    const theirs: Suggestion = {
      suggestionId: 'x',
      userId: 'u2',
      date: '2026-12-17',
      type: 'lower_target',
      riskLevel: 'high',
      reasons: ['r'],
      response: 'pending',
      proposedWeeklyGoal: 1,
    }
    repo.suggestions.push(theirs)
    expect((await respond('u1', 'x', { response: 'accepted' })).statusCode).toBe(404)
    expect(theirs.response).toBe('pending')
  })

  it('401 without a sub; 400 on a bad body', async () => {
    expect((await respond(undefined, 'x', { response: 'accepted' })).statusCode).toBe(401)
    expect((await respond('u1', 'x', { response: 'maybe' })).statusCode).toBe(400)
    expect((await respond('u1', 'x', { response: 'accepted', userId: 'u2' })).statusCode).toBe(400)
  })
})
