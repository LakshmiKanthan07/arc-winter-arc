import { beforeEach, describe, expect, it } from 'vitest'
import type { Session } from '../../../shared/types'
import { SessionConflictError } from '../_lib/db'
import { event, memoryRepo, parse, profile } from '../_lib/testing'
import { makeSessionsHandler } from './sessions'

const NOW = new Date('2026-12-17T06:00:00Z') // 2026-12-17 in Asia/Kolkata
const set = {
  exercise: 'squat' as const,
  reps: 12,
  durationSec: 40,
  restSec: 90,
  corrected: false,
  method: 'camera' as const,
}
const body = {
  date: '2026-12-17',
  status: 'done',
  energy: 4,
  motivation: 3,
  sleep: 7.5,
  durationSec: 1800,
  method: 'camera',
  sets: [set],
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
    expect(out).toMatchObject({
      ...body,
      durationSec: 130, // from the set, not the 1800 sent
      sets: [{ ...set, verified: true }],
    })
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
    ['set reps 0', { sets: [{ ...set, reps: 0 }] }],
    ['manual set', { sets: [{ ...set, method: 'manual' }] }],
    ['timer set beside a camera set', { sets: [set, { ...set, method: 'timer' }] }],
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

  it('camera sets are verified unless the tracker saw a problem', async () => {
    const res = await handler(
      event('POST /sessions', {
        sub: 'u1',
        body: {
          ...body,
          sets: [
            set,
            { ...set, trackingIssue: 'second_person' },
            { ...set, trackingIssue: 'tracking_lost' },
          ],
        },
      }),
    )
    const sets = parse(res).session.sets
    expect(sets[0]).toMatchObject({ verified: true })
    expect(sets[0]).not.toHaveProperty('unverifiedReason')
    expect(sets[1]).toMatchObject({ verified: false, unverifiedReason: 'second_person' })
    expect(sets[2]).toMatchObject({ verified: false, unverifiedReason: 'tracking_lost' })
    expect(sets[1]).not.toHaveProperty('trackingIssue')
  })

  it.each(['done', 'shorter'])(
    '%s with no camera set that day → camera_set_required',
    async (status) => {
      const res = await handler(
        event('POST /sessions', { sub: 'u1', body: { ...body, status, sets: [] } }),
      )
      expect(res.statusCode).toBe(400)
      expect(parse(res).error).toMatchObject({
        code: 'camera_set_required',
        message: expect.stringMatching(/with the camera/),
      })
      expect(repo.sessions).toHaveLength(0)
    },
  )

  it('skipped needs no sets', async () => {
    const res = await handler(
      event('POST /sessions', { sub: 'u1', body: { ...body, status: 'skipped', sets: [] } }),
    )
    expect(res.statusCode).toBe(201)
    expect(parse(res).session.durationSec).toBe(1800) // no sets to total: the sent value stays
  })

  it('a camera set already stored that day is enough; an old manual set or another day is not', async () => {
    const post = () => handler(event('POST /sessions', { sub: 'u1', body: { ...body, sets: [] } }))
    const old = { ...set, setId: 'x', sessionId: 's', verified: false }
    repo.sessions.push(stored('u1', '2026-12-16', { sets: [{ ...old, method: 'camera' }] }))
    repo.sessions.push(stored('u1', '2026-12-17', { sets: [{ ...old, method: 'manual' }] }))
    expect(parse(await post()).error.code).toBe('camera_set_required')
    repo.sessions[1]!.sets.push({ ...old, method: 'camera' })
    const res = await post()
    expect(res.statusCode).toBe(200)
    // History is kept as it was stored.
    expect(parse(res).session.sets.map((s: { method: string }) => s.method)).toEqual([
      'manual',
      'camera',
    ])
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

describe('POST /sessions — retries and simultaneous saves', () => {
  const ID_A = '11111111-1111-4111-8111-111111111111'
  const ID_B = '22222222-2222-4222-8222-222222222222'
  const post = (sets: unknown[], extra = {}) =>
    handler(event('POST /sessions', { sub: 'u1', body: { ...body, sets, ...extra } }))
  const ids = () => repo.sessions[0]!.sets.map((s) => s.setId)

  /** Another save lands right after each of the first `times` reads. */
  const interfere = (times: number) => {
    const { getSession } = repo
    let reads = 0
    repo.getSession = async (userId, date) => {
      const read = structuredClone(await getSession(userId, date))
      if (++reads <= times) {
        const other = { ...set, setId: `other-${reads}`, sessionId: 's', verified: true }
        if (read) repo.sessions[0]!.sets.push(other)
        else repo.sessions.push(stored(userId, date, { sets: [other] }))
      }
      return read
    }
    return () => reads
  }

  it('keeps the phone’s setId, and a retry of the same set adds nothing', async () => {
    expect((await post([{ ...set, setId: ID_A }])).statusCode).toBe(201)
    const before = structuredClone(repo.sessions)
    const res = await post([{ ...set, setId: ID_A }])
    expect(res.statusCode).toBe(200)
    expect(ids()).toEqual([ID_A])
    expect(repo.sessions).toEqual(before)
  })

  it('a retry succeeds on a day that is already full', async () => {
    const full = Array.from({ length: 100 }, (_, i) => ({
      ...set,
      setId: i ? `s${i}` : ID_A,
      sessionId: 's',
      verified: true,
    }))
    repo.sessions.push(stored('u1', '2026-12-17', { sets: full }))
    expect((await post([{ ...set, setId: ID_A }])).statusCode).toBe(200)
    expect((await post([{ ...set, setId: ID_B }])).statusCode).toBe(400)
    expect(repo.sessions[0]!.sets).toHaveLength(100)
  })

  it('a setId repeated in one request is stored once', async () => {
    await post([
      { ...set, setId: ID_A },
      { ...set, setId: ID_A },
      { ...set, setId: ID_B },
    ])
    expect(ids()).toEqual([ID_A, ID_B])
  })

  it('identical sets without IDs still append', async () => {
    await post([set, set])
    await post([set])
    expect(new Set(ids()).size).toBe(3)
  })

  it('a setId that is not a UUID → 400', async () => {
    expect((await post([{ ...set, setId: 'nope' }])).statusCode).toBe(400)
  })

  it.each(['first save of the day', 'day already has a set'])(
    'a conflict then success keeps both sets: %s',
    async (kind) => {
      if (kind !== 'first save of the day') await post([{ ...set, setId: ID_A }])
      const had = repo.sessions[0]?.sets.length ?? 0
      const reads = interfere(1)
      const res = await post([{ ...set, setId: ID_B }])
      expect(res.statusCode).toBe(200)
      expect(reads()).toBe(2)
      expect(ids().slice(had)).toEqual(['other-1', ID_B])
      const day = repo.sessions[0]!
      expect(day.durationSec).toBe(130 * (had + 2))
      expect(day.sets.at(-1)!.sessionId).toBe(day.sessionId)
    },
  )

  it('a save that landed but reported a conflict is not added again, even without a setId', async () => {
    const { putSession } = repo
    let first = true
    repo.putSession = async (s, previous) => {
      await putSession(s, previous)
      if (first) {
        first = false
        throw new SessionConflictError()
      }
    }
    expect((await post([set])).statusCode).toBe(200)
    expect(ids()).toHaveLength(1)
  })

  it('3 conflicts → 409 conflict, and the set is not stored', async () => {
    const reads = interfere(99)
    const res = await post([{ ...set, setId: ID_A }])
    expect(res.statusCode).toBe(409)
    expect(parse(res).error).toEqual({
      code: 'conflict',
      message: expect.stringMatching(/try again/),
    })
    expect(reads()).toBe(3)
    expect(ids()).not.toContain(ID_A)
  })

  it('totals work and rest over every set of the day, not the time sent', async () => {
    await post([set], { durationSec: 130 })
    const res = await post([{ ...set, durationSec: 60, restSec: 30 }], { durationSec: 130 })
    expect(parse(res).session.durationSec).toBe(220)
  })

  it('caps the total at 24 hours', async () => {
    const res = await post([{ ...set, durationSec: 86_400, restSec: 1 }])
    expect(parse(res).session.durationSec).toBe(86_400)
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

  it('sessions stored before v2.0 still read; face-check fields and reasons are left out', async () => {
    const old = { ...set, setId: 'x', sessionId: 's' }
    repo.sessions.push({
      ...stored('u1', '2026-12-10', {
        sets: [
          { ...old, verified: true, faceCheckId: 'fc' },
          { ...old, verified: false, unverifiedReason: 'face_mismatch' },
          { ...old, verified: false, unverifiedReason: 'second_person' },
          { ...old, verified: false, method: 'manual' },
        ] as never,
      }),
      livenessPassed: true,
    } as Session)
    const [s] = parse(await handler(event('GET /sessions', { sub: 'u1' }))).sessions
    expect(s).not.toHaveProperty('livenessPassed')
    expect(s.sets).toEqual([
      { ...old, verified: true },
      { ...old, verified: false },
      { ...old, verified: false, unverifiedReason: 'second_person' },
      { ...old, verified: false, method: 'manual' },
    ])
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

describe('POST /sessions — check-in ownership', () => {
  const post = (bodyExtra: Record<string, unknown>) =>
    handler(event('POST /sessions', { sub: 'u1', body: { ...body, ...bodyExtra } }))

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
    expect((await post({ checkInId: 'ci-2' })).statusCode).toBe(404)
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
    expect((await post({ checkInId: 'ci-1' })).statusCode).toBe(201)
  })
})

it('an old tab that still sends faceCheckId keeps its set; the key is dropped', async () => {
  const res = await handler(
    event('POST /sessions', {
      sub: 'u1',
      body: { ...body, sets: [{ ...set, faceCheckId: 'fc1' }] },
    }),
  )
  expect(res.statusCode).toBe(201)
  expect(parse(res).session.sets[0]).toMatchObject({ verified: true })
  expect(JSON.stringify(repo.sessions)).not.toContain('faceCheckId')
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
