import { beforeEach, describe, expect, it } from 'vitest'
import type { Session } from '../../../shared/types'
import { event, memoryRepo, parse, profile } from '../_lib/testing'
import { makeSessionsHandler } from './sessions'

const NOW = new Date('2026-12-17T06:00:00Z') // 2026-12-17 in Asia/Kolkata
const body = {
  date: '2026-12-17',
  status: 'done',
  energy: 4,
  motivation: 3,
  sleep: 7.5,
  durationSec: 1800,
  method: 'manual',
}
const set = {
  exercise: 'squat',
  reps: 12,
  durationSec: 40,
  restSec: 90,
  corrected: false,
  method: 'camera',
}

let repo: ReturnType<typeof memoryRepo>
let handler: ReturnType<typeof makeSessionsHandler>
beforeEach(() => {
  repo = memoryRepo()
  repo.profiles.set('u1', profile('u1'))
  handler = makeSessionsHandler(repo, () => NOW)
})

const stored = (userId: string, date: string, extra: Partial<Session> = {}): Session => ({
  sessionId: `s-${userId}-${date}`,
  userId,
  date,
  status: 'done',
  energy: 3,
  motivation: 3,
  sleep: 7,
  durationSec: 0,
  method: 'manual',
  livenessPassed: false,
  sets: [],
  ...extra,
})

describe('auth', () => {
  it.each(['POST /sessions', 'GET /sessions'])('%s without a sub → 401', async (route) => {
    const res = await handler(event(route, { body }))
    expect(res.statusCode).toBe(401)
    expect(repo.sessions).toHaveLength(0)
  })
})

describe('POST /sessions', () => {
  it('201 creates a session owned by the token user, without userId in the response', async () => {
    const res = await handler(event('POST /sessions', { sub: 'u1', body }))
    expect(res.statusCode).toBe(201)
    const out = parse(res).session
    expect(out).toMatchObject({ ...body, livenessPassed: false, sets: [] })
    expect(out).not.toHaveProperty('userId')
    expect(repo.sessions[0]?.userId).toBe('u1')
  })

  it.each([
    ['userId', { userId: 'u2' }],
    ['livenessPassed', { livenessPassed: true }],
    ['energy 6', { energy: 6 }],
    ['motivation 0', { motivation: 0 }],
    ['sleep 7.3', { sleep: 7.3 }],
    ['sleep 15', { sleep: 15 }],
    ['bad status', { status: 'maybe' }],
    ['bad date', { date: '17/12/2026' }],
    ['reason over 200 chars', { reason: 'x'.repeat(201) }],
    ['set reps 501', { sets: [{ ...set, reps: 501 }] }],
    ['client-sent verified', { sets: [{ ...set, verified: true }] }],
    ['unknown exercise', { sets: [{ ...set, exercise: 'deadlift' }] }],
  ])('%s → 400', async (_label, override) => {
    const res = await handler(
      event('POST /sessions', { sub: 'u1', body: { ...body, ...override } }),
    )
    expect(res.statusCode).toBe(400)
    expect(parse(res).error.code).toBe('validation_failed')
    expect(repo.sessions).toHaveLength(0)
  })

  it('rejects a future date in the user timezone', async () => {
    const res = await handler(
      event('POST /sessions', { sub: 'u1', body: { ...body, date: '2026-12-18' } }),
    )
    expect(res.statusCode).toBe(400)
    expect(parse(res).error.message).toMatch(/future/)
  })

  it.each([
    ['yesterday', '2026-12-16', 201],
    ['two days ago', '2026-12-15', 400],
    ['last month', '2026-11-17', 400],
  ])('backfill: %s → %i (QA B2)', async (_l, date, status) => {
    const res = await handler(event('POST /sessions', { sub: 'u1', body: { ...body, date } }))
    expect(res.statusCode).toBe(status)
    if (status === 400) expect(parse(res).error.code).toBe('date_out_of_range')
  })

  it('409 profile_required without a profile', async () => {
    const res = await handler(event('POST /sessions', { sub: 'nobody', body }))
    expect(res.statusCode).toBe(409)
  })

  it('re-posting a date replaces the check-in and appends sets (200)', async () => {
    await handler(event('POST /sessions', { sub: 'u1', body: { ...body, sets: [set] } }))
    const res = await handler(
      event('POST /sessions', {
        sub: 'u1',
        body: { ...body, status: 'shorter', sets: [{ ...set, reps: 8 }] },
      }),
    )
    expect(res.statusCode).toBe(200)
    const out = parse(res).session
    expect(out.status).toBe('shorter')
    expect(out.sets.map((s: { reps: number }) => s.reps)).toEqual([12, 8])
    expect(repo.sessions).toHaveLength(1)
    expect(out.sets.every((s: { sessionId: string }) => s.sessionId === out.sessionId)).toBe(true)
  })

  it('does not touch another user’s session on the same date', async () => {
    repo.sessions.push(stored('u2', '2026-12-17', { sets: [] }))
    await handler(event('POST /sessions', { sub: 'u1', body }))
    expect(repo.sessions.find((s) => s.userId === 'u2')?.status).toBe('done')
    expect(repo.sessions.filter((s) => s.userId === 'u1')).toHaveLength(1)
  })

  it('server decides verification: camera sets are unverified with a reason, manual sets have none', async () => {
    repo.profiles.set('u1', profile('u1', { faceConsent: false }))
    const res = await handler(
      event('POST /sessions', {
        sub: 'u1',
        body: {
          ...body,
          sets: [set, { ...set, method: 'manual' }, { ...set, trackingIssue: 'second_person' }],
        },
      }),
    )
    const sets = parse(res).session.sets
    expect(sets[0]).toMatchObject({ verified: false, unverifiedReason: 'no_consent' })
    expect(sets[1]).toEqual(expect.objectContaining({ verified: false }))
    expect(sets[1]).not.toHaveProperty('unverifiedReason')
    expect(sets[2]).toMatchObject({ verified: false, unverifiedReason: 'second_person' })
    expect(sets[0]).not.toHaveProperty('trackingIssue')
  })

  it('no enrolled face → no_face_enrolled; enrolled but no check → check_error', async () => {
    let sets = parse(
      await handler(event('POST /sessions', { sub: 'u1', body: { ...body, sets: [set] } })),
    ).session.sets
    expect(sets[0].unverifiedReason).toBe('no_face_enrolled')
    repo.profiles.set('u1', profile('u1', { faceId: 'face-1' }))
    sets = parse(
      await handler(
        event('POST /sessions', {
          sub: 'u1',
          body: { ...body, date: '2026-12-16', sets: [{ ...set, faceCheckId: 'fc' }] },
        }),
      ),
    ).session.sets
    expect(sets[0].unverifiedReason).toBe('check_error')
  })

  it('caps a session at 100 sets in total', async () => {
    repo.sessions.push(
      stored('u1', '2026-12-17', {
        sets: Array.from({ length: 100 }, (_, i) => ({
          setId: `${i}`,
          sessionId: 's',
          exercise: 'squat' as const,
          reps: 1,
          durationSec: 1,
          restSec: 0,
          corrected: false,
          method: 'manual' as const,
          verified: false,
        })),
      }),
    )
    const res = await handler(
      event('POST /sessions', { sub: 'u1', body: { ...body, sets: [set] } }),
    )
    expect(res.statusCode).toBe(400)
  })
})

describe('GET /sessions', () => {
  it('returns only the caller’s sessions, newest first, default six weeks', async () => {
    repo.sessions.push(
      stored('u1', '2026-11-05'),
      stored('u1', '2026-11-06'),
      stored('u1', '2026-12-10'),
      stored('u2', '2026-12-11'),
    )
    const res = await handler(event('GET /sessions', { sub: 'u1' }))
    expect(res.statusCode).toBe(200)
    const dates = parse(res).sessions.map((s: Session) => s.date)
    expect(dates).toEqual(['2026-12-10', '2026-11-06']) // 2026-11-06 = today − 41 days
    expect(JSON.stringify(parse(res))).not.toMatch(/u2|userId/)
  })

  it('filters out foreign records even if the repository returned them', async () => {
    const leaky = makeSessionsHandler(
      { ...repo, listSessions: async () => [stored('u2', '2026-12-10')] },
      () => NOW,
    )
    expect(parse(await leaky(event('GET /sessions', { sub: 'u1' }))).sessions).toEqual([])
  })

  it('honours from/to', async () => {
    repo.sessions.push(stored('u1', '2026-12-01'), stored('u1', '2026-12-05'))
    const res = await handler(
      event('GET /sessions', { sub: 'u1', query: { from: '2026-12-02', to: '2026-12-06' } }),
    )
    expect(parse(res).sessions.map((s: Session) => s.date)).toEqual(['2026-12-05'])
  })

  it.each([
    ['from after to', { from: '2026-12-10', to: '2026-12-01' }],
    ['range over 92 days', { from: '2026-01-01', to: '2026-12-01' }],
    ['bad date', { from: 'yesterday' }],
    ['unknown param', { userId: 'u2' }],
  ])('%s → 400', async (_label, query) => {
    const res = await handler(event('GET /sessions', { sub: 'u1', query }))
    expect(res.statusCode).toBe(400)
  })

  it('no profile yet → empty list', async () => {
    expect(parse(await handler(event('GET /sessions', { sub: 'new' })))).toEqual({ sessions: [] })
  })
})

describe('POST /sessions — face checks and check-in ownership', () => {
  const check = (extra: Record<string, unknown> = {}) => ({
    checkId: 'fc1',
    userId: 'u1',
    localDate: '2026-12-17',
    kind: 'still' as const,
    passed: true,
    ...extra,
  })
  const post = (setExtra: Record<string, unknown>, bodyExtra: Record<string, unknown> = {}) =>
    handler(
      event('POST /sessions', {
        sub: 'u1',
        body: { ...body, ...bodyExtra, sets: [{ ...set, ...setExtra }] },
      }),
    )

  beforeEach(() => repo.profiles.set('u1', profile('u1', { faceId: 'face-1' })))

  it('own passed check from today → verified', async () => {
    repo.faceChecks.push(check())
    expect(parse(await post({ faceCheckId: 'fc1' })).session.sets[0]).toMatchObject({
      verified: true,
    })
  })
  it('own failed check → its reason', async () => {
    repo.faceChecks.push(check({ passed: false, reason: 'face_mismatch' }))
    expect(parse(await post({ faceCheckId: 'fc1' })).session.sets[0].unverifiedReason).toBe(
      'face_mismatch',
    )
  })
  it.each([
    ['another user’s check', check({ userId: 'u2' })],
    ['a check from another day', check({ localDate: '2026-12-16' })],
    ['a liveness session placeholder', check({ kind: 'liveness_session' })],
  ])('%s → check_error, never verified', async (_l, c) => {
    repo.faceChecks.push(c)
    expect(parse(await post({ faceCheckId: 'fc1' })).session.sets[0]).toMatchObject({
      verified: false,
      unverifiedReason: 'check_error',
    })
  })
  it('one passed check verifies only the first set that carries it (QA B1)', async () => {
    repo.faceChecks.push(check())
    const res = await handler(
      event('POST /sessions', {
        sub: 'u1',
        body: { ...body, sets: Array.from({ length: 5 }, () => ({ ...set, faceCheckId: 'fc1' })) },
      }),
    )
    expect(parse(res).session.sets.map((x: { verified: boolean }) => x.verified)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ])
    expect(parse(res).session.sets[1].unverifiedReason).toBe('check_reused')
  })
  it('a check used by a stored set cannot verify a set in a later post (QA B1)', async () => {
    repo.faceChecks.push(check())
    const first = parse(await post({ faceCheckId: 'fc1' })).session.sets[0]
    expect(first).toMatchObject({ verified: true, faceCheckId: 'fc1' })
    const second = parse(await post({ faceCheckId: 'fc1' })).session.sets[1]
    expect(second).toMatchObject({ verified: false, unverifiedReason: 'check_reused' })
    expect(second).not.toHaveProperty('faceCheckId')
  })

  it('a passed liveness check today marks livenessPassed', async () => {
    repo.faceChecks.push(check({ kind: 'liveness' }))
    expect(parse(await post({})).session.livenessPassed).toBe(true)
  })
  it('checkInId must be the caller’s own check-in', async () => {
    repo.checkIns.push({
      checkInId: 'ci-2',
      userId: 'u2',
      timestamp: 't',
      localDate: '2026-12-17',
      distanceM: 1,
      accuracyM: 1,
      confirmed: true,
      points: 10,
    })
    expect((await post({}, { checkInId: 'ci-2' })).statusCode).toBe(404)
    repo.checkIns.push({
      checkInId: 'ci-1',
      userId: 'u1',
      timestamp: 't',
      localDate: '2026-12-17',
      distanceM: 1,
      accuracyM: 1,
      confirmed: true,
      points: 10,
    })
    expect((await post({}, { checkInId: 'ci-1' })).statusCode).toBe(201)
  })
})

describe('member stats refresh', () => {
  const member = (groupId: string) => ({
    groupId,
    userId: 'u1',
    displayName: 'P',
    joinedAt: '2026-12-01T00:00:00Z',
  })

  it("a saved session refreshes the user's stats on every group they belong to", async () => {
    repo.members.push(member('g1'), member('g2'))
    expect((await handler(event('POST /sessions', { sub: 'u1', body }))).statusCode).toBe(201)
    for (const m of repo.members)
      expect(m.stats).toMatchObject({ computedOn: '2026-12-17', timezone: 'Asia/Kolkata' })
  })

  it('a failed refresh never fails the save', async () => {
    repo.updateMemberStats = async () => {
      throw new Error('ddb down')
    }
    expect((await handler(event('POST /sessions', { sub: 'u1', body }))).statusCode).toBe(201)
    expect(repo.sessions).toHaveLength(1)
  })
})

describe('§6.9: energy and motivation are optional', () => {
  it('a session without them saves (201); none are stored or returned', async () => {
    const { energy: _e, motivation: _m, ...rest } = body
    const res = await handler(
      event('POST /sessions', { sub: 'u1', body: { ...rest, sets: [set] } }),
    )
    expect(res.statusCode).toBe(201)
    const s = parse(res).session
    expect(s).not.toHaveProperty('energy')
    expect(s).not.toHaveProperty('motivation')
    expect(s.sets.map((x: { reps: number }) => x.reps)).toEqual([12])
    expect(repo.sessions[0]).not.toHaveProperty('energy')
  })

  it('an old client that still sends them is accepted; out-of-range values are still 400', async () => {
    expect((await handler(event('POST /sessions', { sub: 'u1', body }))).statusCode).toBe(201)
    expect(
      (await handler(event('POST /sessions', { sub: 'u1', body: { ...body, energy: 6 } })))
        .statusCode,
    ).toBe(400)
  })
})
