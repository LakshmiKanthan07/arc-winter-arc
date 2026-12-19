import { beforeEach, describe, expect, it } from 'vitest'
import type { Session } from '../../../shared/types'
import { INVITE_CODE_ALPHABET } from '../../../shared/types'
import { event, memoryRepo, parse, profile } from '../_lib/testing'
import { makeGroupsHandler, newInviteCode } from './groups'

const NOW = new Date('2026-12-17T06:00:00Z')
let repo: ReturnType<typeof memoryRepo>
let handler: ReturnType<typeof makeGroupsHandler>

const call = (
  route: string,
  sub: string | undefined,
  opts: { body?: unknown; id?: string; query?: Record<string, string> } = {},
) =>
  handler({
    ...event(route, {
      ...(sub && { sub }),
      ...(opts.body !== undefined && { body: opts.body }),
      ...(opts.query && { query: opts.query }),
    }),
    ...(opts.id && { pathParameters: { id: opts.id } }),
  })

const create = async (sub = 'u1', name = 'Morning crew') =>
  parse(await call('POST /groups', sub, { body: { name, displayName: `${sub}-name` } })).group

beforeEach(() => {
  repo = memoryRepo()
  handler = makeGroupsHandler(repo, () => NOW)
})

describe('auth & validation', () => {
  it.each([
    'POST /groups',
    'GET /groups',
    'POST /groups/join',
    'GET /groups/{id}/leaderboard',
    'DELETE /groups/{id}/me',
  ])('%s without a sub → 401', async (r) => {
    expect((await call(r, undefined, { body: {}, id: 'g' })).statusCode).toBe(401)
  })
  it.each([
    ['empty name', { name: '', displayName: 'P' }],
    ['name over 40', { name: 'x'.repeat(41), displayName: 'P' }],
    ['displayName over 30', { name: 'G', displayName: 'x'.repeat(31) }],
    ['ownerId from client', { name: 'G', displayName: 'P', ownerId: 'u2' }],
  ])('POST /groups %s → 400', async (_l, body) => {
    expect((await call('POST /groups', 'u1', { body })).statusCode).toBe(400)
  })
})

describe('create / list / join / leave', () => {
  it('creates a group with a 6-char lookalike-free code; creator is the first member', async () => {
    const g = await create()
    expect(g).toMatchObject({ name: 'Morning crew', memberCount: 1 })
    expect(g.inviteCode).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/)
    expect(parse(await call('GET /groups', 'u1')).groups).toEqual([
      { ...g, myDisplayName: 'u1-name' },
    ])
  })

  it('invite codes never contain 0/O/1/I/L', () => {
    for (let i = 0; i < 200; i++)
      for (const c of newInviteCode()) expect(INVITE_CODE_ALPHABET).toContain(c)
  })

  it('join by code (case-insensitive); joining twice updates the display name', async () => {
    const g = await create()
    const res = await call('POST /groups/join', 'u2', {
      body: { inviteCode: g.inviteCode.toLowerCase(), displayName: 'Bee' },
    })
    expect(res.statusCode).toBe(200)
    expect(parse(res).group.memberCount).toBe(2)
    await call('POST /groups/join', 'u2', {
      body: { inviteCode: g.inviteCode, displayName: 'Bee 2' },
    })
    expect(parse(await call('GET /groups', 'u2')).groups[0].myDisplayName).toBe('Bee 2')
  })

  it('bad code → 404; full group → 409', async () => {
    expect(
      (await call('POST /groups/join', 'u2', { body: { inviteCode: 'ZZZZZZ', displayName: 'B' } }))
        .statusCode,
    ).toBe(404)
    const g = await create()
    repo.groups.get(g.groupId)!.memberCount = 20
    expect(
      parse(
        await call('POST /groups/join', 'u2', {
          body: { inviteCode: g.inviteCode, displayName: 'B' },
        }),
      ).error.code,
    ).toBe('group_full')
  })

  it('GET /groups shows only the caller’s groups', async () => {
    await create('u1', 'Mine')
    await create('u2', 'Theirs')
    expect(
      parse(await call('GET /groups', 'u1')).groups.map((g: { name: string }) => g.name),
    ).toEqual(['Mine'])
  })

  it('leave removes only the caller; not a member → 404', async () => {
    const g = await create()
    await call('POST /groups/join', 'u2', { body: { inviteCode: g.inviteCode, displayName: 'B' } })
    expect((await call('DELETE /groups/{id}/me', 'u3', { id: g.groupId })).statusCode).toBe(404)
    expect((await call('DELETE /groups/{id}/me', 'u2', { id: g.groupId })).statusCode).toBe(204)
    expect(repo.members.map((m) => m.userId)).toEqual(['u1'])
  })
})

describe('leaderboard', () => {
  const verifiedSession = (userId: string, date: string): Session => ({
    sessionId: date,
    userId,
    date,
    status: 'done',
    energy: 1,
    motivation: 1,
    sleep: 3,
    reason: 'secret reason',
    durationSec: 0,
    method: 'camera',
    livenessPassed: true,
    sets: [
      {
        setId: 's',
        sessionId: date,
        exercise: 'squat',
        reps: 10,
        durationSec: 30,
        restSec: 0,
        corrected: false,
        method: 'camera',
        verified: true,
      },
    ],
  })
  const setup = async () => {
    for (const u of ['u1', 'u2']) {
      repo.profiles.set(
        u,
        profile(u, { trainingDays: [1, 2, 3, 4, 5], createdAt: '2026-12-01T00:00:00.000Z' }),
      )
      repo.goals.push({
        userId: u,
        effectiveFrom: '2026-12-01',
        weeklyGoal: 3,
        dailyGoal: 3,
        trainingDays: [1, 2, 3, 4, 5],
      })
    }
    const g = await create('u1')
    await call('POST /groups/join', 'u2', {
      body: { inviteCode: g.inviteCode, displayName: 'Teammate' },
    })
    // u1: verified set on 12-16 + check-in (counts); u2: check-in with only an unverified set (doesn't count)
    repo.sessions.push(verifiedSession('u1', '2026-12-15'), verifiedSession('u1', '2026-12-16'))
    repo.sessions.push({
      ...verifiedSession('u2', '2026-12-16'),
      sets: [
        {
          ...verifiedSession('u2', '2026-12-16').sets[0]!,
          verified: false,
          unverifiedReason: 'second_person',
        },
      ],
    })
    const ci = (userId: string) => ({
      checkInId: userId,
      userId,
      timestamp: 't',
      localDate: '2026-12-16',
      distanceM: 5,
      accuracyM: 5,
      confirmed: true,
      points: 25,
    })
    repo.checkIns.push(ci('u1'), ci('u2'))
    return g
  }

  it('members only; a non-member (or unknown group) gets 404', async () => {
    const g = await setup()
    expect((await call('GET /groups/{id}/leaderboard', 'u3', { id: g.groupId })).statusCode).toBe(
      404,
    )
    expect((await call('GET /groups/{id}/leaderboard', 'u1', { id: 'nope' })).statusCode).toBe(404)
  })

  it('exposes ONLY displayName, streak, consistencyPct, determinationScore (+ rank, isMe)', async () => {
    const g = await setup()
    const out = parse(await call('GET /groups/{id}/leaderboard', 'u1', { id: g.groupId }))
    for (const e of out.entries)
      expect(Object.keys(e).sort()).toEqual([
        'consistencyPct',
        'determinationScore',
        'displayName',
        'isMe',
        'rank',
        'streak',
      ])
    expect(JSON.stringify(out)).not.toMatch(/secret reason|risk|sleep|motivation|energy|userId|u2"/)
  })

  it('streak and consistency count only verified sessions (QA B3)', async () => {
    const g = await setup()
    const out = parse(await call('GET /groups/{id}/leaderboard', 'u1', { id: g.groupId }))
    const byName = Object.fromEntries(
      out.entries.map((e: { displayName: string }) => [e.displayName, e]),
    )
    expect(byName['u1-name'].streak).toBeGreaterThan(0)
    // u2 logged 12-16 as done, but with no verified set it doesn't count here.
    expect(byName.Teammate).toMatchObject({ streak: 0, consistencyPct: 0 })
  })

  it('determination ranks only verified points; unverified teammate gets 0', async () => {
    const g = await setup()
    const out = parse(
      await call('GET /groups/{id}/leaderboard', 'u2', {
        id: g.groupId,
        query: { metric: 'determination' },
      }),
    )
    expect(out.metric).toBe('determination')
    expect(out.entries).toEqual([
      expect.objectContaining({
        rank: 1,
        displayName: 'u1-name',
        determinationScore: 25,
        isMe: false,
      }),
      expect.objectContaining({
        rank: 2,
        displayName: 'Teammate',
        determinationScore: 0,
        isMe: true,
      }),
    ])
  })

  it('bad metric → 400', async () => {
    const g = await setup()
    expect(
      (
        await call('GET /groups/{id}/leaderboard', 'u1', {
          id: g.groupId,
          query: { metric: 'risk' },
        })
      ).statusCode,
    ).toBe(400)
  })
})

describe('leaderboard stored stats', () => {
  const setup = async () => {
    for (const u of ['u1', 'u2', 'u3']) repo.profiles.set(u, profile(u))
    const g = await create('u1')
    for (const u of ['u2', 'u3'])
      await call('POST /groups/join', u, { body: { inviteCode: g.inviteCode, displayName: u } })
    const reads: string[] = []
    const orig = repo.listSessions
    repo.listSessions = async (userId, r) => (reads.push(userId), orig(userId, r))
    return { g, reads }
  }

  it('missing stats are computed once, saved, and the next view reads no records', async () => {
    const { g, reads } = await setup()
    await call('GET /groups/{id}/leaderboard', 'u1', { id: g.groupId })
    expect(reads.sort()).toEqual(['u1', 'u2', 'u3'])
    expect(repo.members.every((m) => m.stats?.computedOn === '2026-12-17')).toBe(true)
    reads.length = 0
    await call('GET /groups/{id}/leaderboard', 'u2', { id: g.groupId })
    expect(reads).toEqual([])
  })

  it('fresh stored stats are served as-is; stale (yesterday) are recomputed', async () => {
    const { g, reads } = await setup()
    const stats = (computedOn: string, streak: number) => ({
      streak,
      consistencyPct: 50,
      determinationScore: 20,
      computedOn,
      timezone: 'Asia/Kolkata',
    })
    for (const m of repo.members)
      m.stats = m.userId === 'u3' ? stats('2026-12-16', 9) : stats('2026-12-17', 4)
    const out = parse(await call('GET /groups/{id}/leaderboard', 'u1', { id: g.groupId }))
    expect(reads).toEqual(['u3'])
    const byName = Object.fromEntries(
      out.entries.map((e: { displayName: string }) => [e.displayName, e]),
    )
    expect(byName.u2).toMatchObject({ streak: 4, consistencyPct: 50, determinationScore: 20 })
    expect(byName.u3.streak).toBe(0) // recomputed from (no) records, not yesterday's 9
    expect(Object.keys(byName.u2).sort()).toEqual([
      'consistencyPct',
      'determinationScore',
      'displayName',
      'isMe',
      'rank',
      'streak',
    ])
  })

  it('a failed write-back still returns the board', async () => {
    const { g } = await setup()
    repo.updateMemberStats = async () => {
      throw new Error('ddb down')
    }
    const res = await call('GET /groups/{id}/leaderboard', 'u1', { id: g.groupId })
    expect(res.statusCode).toBe(200)
    expect(parse(res).entries).toHaveLength(3)
  })
})

describe('body details never leave the user (spec §6.8)', () => {
  const BODY_KEYS = /heightCm|weightKg|birthYear|fitnessLevel|bmi|weights/

  it('GET /groups and the leaderboard carry no body field, even when every member has one', async () => {
    for (const u of ['u1', 'u2'])
      repo.profiles.set(
        u,
        profile(u, { heightCm: 175, weightKg: 70.5, birthYear: 1998, fitnessLevel: 'advanced' }),
      )
    const g = await create('u1')
    await call('POST /groups/join', 'u2', { body: { inviteCode: g.inviteCode, displayName: 'B' } })
    for (const res of [
      await call('GET /groups', 'u1'),
      await call('GET /groups/{id}/leaderboard', 'u1', { id: g.groupId }),
    ]) {
      expect(res.statusCode).toBe(200)
      expect(res.body).not.toMatch(BODY_KEYS)
    }
  })
})
