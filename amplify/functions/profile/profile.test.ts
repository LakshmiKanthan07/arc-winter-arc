import { beforeEach, describe, expect, it } from 'vitest'
import { event, memoryRepo, parse, profile } from '../_lib/testing'
import { makeProfileHandler } from './profile'

const NOW = new Date('2026-12-17T20:00:00Z') // 2026-12-18 in Asia/Kolkata
const body = {
  name: 'Priya',
  trainingDays: [1, 3, 5],
  timezone: 'Asia/Kolkata',
  locationConsent: true,
  faceConsent: false,
}

let repo: ReturnType<typeof memoryRepo>
let handler: ReturnType<typeof makeProfileHandler>
beforeEach(() => {
  repo = memoryRepo()
  handler = makeProfileHandler(repo, () => NOW)
})

describe('auth', () => {
  it.each(['GET /profile', 'PUT /profile', 'PUT /goals', 'PUT /gym', 'DELETE /me'])(
    '%s without a sub → 401',
    async (route) => {
      const res = await handler(event(route, { body }))
      expect(res.statusCode).toBe(401)
      expect(parse(res)).toEqual({ error: { code: 'unauthorized', message: expect.any(String) } })
      expect(repo.profiles.size).toBe(0)
    },
  )
  it('unknown route → 404 route_not_found', async () => {
    expect(parse(await handler(event('GET /nope', { sub: 'u1' }))).error.code).toBe(
      'route_not_found',
    )
  })
})

describe('PUT /profile', () => {
  it('creates the profile for the token user', async () => {
    const res = await handler(event('PUT /profile', { sub: 'u1', body }))
    expect(res.statusCode).toBe(200)
    expect(parse(res).profile).toEqual({
      ...body,
      gymSaved: false,
      gymRadiusM: 150,
      faceEnrolled: false,
      createdAt: NOW.toISOString(),
      heightCm: null,
      weightKg: null,
      birthYear: null,
      fitnessLevel: null,
      bmi: null,
    })
    expect(repo.profiles.get('u1')?.userId).toBe('u1')
  })

  it.each([
    ['userId in body', { ...body, userId: 'u2' }],
    ['faceId in body', { ...body, faceId: 'x' }],
    ['bad timezone', { ...body, timezone: 'Mars/Base' }],
    ['duplicate days', { ...body, trainingDays: [1, 1] }],
    ['day out of range', { ...body, trainingDays: [7] }],
    ['missing consent', { name: 'P', trainingDays: [1], timezone: 'UTC', locationConsent: true }],
  ])('%s → 400 validation_failed', async (_label, bad) => {
    const res = await handler(event('PUT /profile', { sub: 'u1', body: bad }))
    expect(res.statusCode).toBe(400)
    expect(parse(res).error.code).toBe('validation_failed')
    expect(repo.profiles.size).toBe(0)
  })

  it('invalid JSON → 400 invalid_json', async () => {
    const res = await handler(event('PUT /profile', { sub: 'u1', body: '{nope' }))
    expect(parse(res)).toEqual({
      error: { code: 'invalid_json', message: 'Body must be valid JSON' },
    })
  })

  it('keeps createdAt, faceId and gym on update; never returns raw coordinates or faceId', async () => {
    repo.profiles.set('u1', profile('u1', { gymLat: 13, gymLng: 80, faceId: 'face-1' }))
    const res = await handler(
      event('PUT /profile', { sub: 'u1', body: { ...body, faceConsent: true } }),
    )
    const out = parse(res).profile
    expect(out).toMatchObject({
      gymSaved: true,
      faceEnrolled: true,
      createdAt: '2026-12-01T00:00:00.000Z',
    })
    expect(JSON.stringify(out)).not.toMatch(/gymLat|gymLng|faceId|userId/)
    expect(repo.profiles.get('u1')).toMatchObject({ faceId: 'face-1', gymLat: 13 })
  })

  it('revoking location consent forgets the gym', async () => {
    repo.profiles.set('u1', profile('u1', { gymLat: 13, gymLng: 80 }))
    await handler(event('PUT /profile', { sub: 'u1', body: { ...body, locationConsent: false } }))
    expect(repo.profiles.get('u1')).not.toHaveProperty('gymLat')
    expect(repo.profiles.get('u1')).not.toHaveProperty('gymLng')
  })
})

describe('GET /profile', () => {
  it('404 when the caller has no profile, even if another user does', async () => {
    repo.profiles.set('u2', profile('u2'))
    const res = await handler(event('GET /profile', { sub: 'u1' }))
    expect(res.statusCode).toBe(404)
    expect(parse(res).error.code).toBe('not_found')
  })
  it('returns the caller profile and active goal', async () => {
    repo.profiles.set('u1', profile('u1'))
    repo.goals.push({
      userId: 'u1',
      effectiveFrom: '2026-12-01',
      weeklyGoal: 3,
      dailyGoal: 4,
      trainingDays: [1, 3, 5],
    })
    repo.goals.push({
      userId: 'u2',
      effectiveFrom: '2026-12-10',
      weeklyGoal: 1,
      dailyGoal: 1,
      trainingDays: [0],
    })
    const out = parse(await handler(event('GET /profile', { sub: 'u1' })))
    expect(out.profile.name).toBe('Sample user')
    expect(out.goal).toEqual({
      effectiveFrom: '2026-12-01',
      weeklyGoal: 3,
      dailyGoal: 4,
      trainingDays: [1, 3, 5],
    })
  })
})

describe('PUT /goals', () => {
  const goal = { weeklyGoal: 2, dailyGoal: 4, trainingDays: [1, 3, 5] }

  it('409 profile_required without a profile', async () => {
    const res = await handler(event('PUT /goals', { sub: 'u1', body: goal }))
    expect(res.statusCode).toBe(409)
    expect(parse(res).error.code).toBe('profile_required')
  })

  it('appends a goal effective today in the user timezone', async () => {
    repo.profiles.set('u1', profile('u1'))
    const res = await handler(event('PUT /goals', { sub: 'u1', body: goal }))
    expect(res.statusCode).toBe(200)
    expect(parse(res).goal).toEqual({ ...goal, effectiveFrom: '2026-12-18' })
    expect(repo.goals).toEqual([{ ...goal, userId: 'u1', effectiveFrom: '2026-12-18' }])
  })

  it.each([
    ['weeklyGoal above training days', { ...goal, weeklyGoal: 4 }],
    ['weeklyGoal 0', { ...goal, weeklyGoal: 0 }],
    ['dailyGoal 31', { ...goal, dailyGoal: 31 }],
    ['effectiveFrom from client', { ...goal, effectiveFrom: '2026-01-01' }],
  ])('%s → 400', async (_label, bad) => {
    repo.profiles.set('u1', profile('u1'))
    const res = await handler(event('PUT /goals', { sub: 'u1', body: bad }))
    expect(res.statusCode).toBe(400)
    expect(repo.goals).toHaveLength(0)
  })
})

describe('errors', () => {
  it('a repository failure → 500 internal_error with no detail', async () => {
    const failing = makeProfileHandler(
      {
        ...repo,
        getProfile: async () => {
          throw new Error('ddb exploded with secret')
        },
      },
      () => NOW,
    )
    const res = await failing(event('GET /profile', { sub: 'u1' }))
    expect(res.statusCode).toBe(500)
    expect(res.body).not.toMatch(/secret|exploded|stack/)
  })
})

describe('PUT /gym', () => {
  const gym = { lat: 13.0827, lng: 80.2707, accuracyM: 18 }
  it('saves the gym with a 150 m radius and never echoes coordinates', async () => {
    repo.profiles.set('u1', profile('u1'))
    const res = await handler(event('PUT /gym', { sub: 'u1', body: gym }))
    expect(parse(res)).toEqual({ gymSaved: true, gymRadiusM: 150 })
    expect(repo.profiles.get('u1')).toMatchObject({
      gymLat: 13.0827,
      gymLng: 80.2707,
      gymRadiusM: 150,
    })
  })
  it('403 without location consent, 422 at accuracy 100 m, 409 without profile', async () => {
    expect((await handler(event('PUT /gym', { sub: 'u1', body: gym }))).statusCode).toBe(409)
    repo.profiles.set('u1', profile('u1', { locationConsent: false }))
    expect(parse(await handler(event('PUT /gym', { sub: 'u1', body: gym }))).error.code).toBe(
      'consent_required',
    )
    repo.profiles.set('u1', profile('u1'))
    expect(
      parse(await handler(event('PUT /gym', { sub: 'u1', body: { ...gym, accuracyM: 100 } }))).error
        .code,
    ).toBe('low_accuracy')
    expect(repo.profiles.get('u1')).not.toHaveProperty('gymLat')
  })
  it('400 on bad coordinates', async () => {
    repo.profiles.set('u1', profile('u1'))
    expect(
      (await handler(event('PUT /gym', { sub: 'u1', body: { ...gym, lng: 181 } }))).statusCode,
    ).toBe(400)
  })
})

describe('consent withdrawal and DELETE /me (F17)', () => {
  const deleted: string[] = []
  const withFaces = () =>
    makeProfileHandler(repo, () => NOW, { deleteFace: async (id) => void deleted.push(id) })
  beforeEach(() => void deleted.splice(0))

  it('revoking face consent deletes the enrolled face', async () => {
    repo.profiles.set('u1', profile('u1', { faceId: 'face-1' }))
    const res = await withFaces()(event('PUT /profile', { sub: 'u1', body }))
    expect(deleted).toEqual(['face-1'])
    expect(parse(res).profile.faceEnrolled).toBe(false)
    expect(repo.profiles.get('u1')).not.toHaveProperty('faceId')
  })

  it('DELETE /me removes the face and every record of the caller only', async () => {
    repo.profiles.set('u1', profile('u1', { faceId: 'face-1' }))
    repo.profiles.set('u2', profile('u2', { faceId: 'face-2' }))
    repo.goals.push({
      userId: 'u1',
      effectiveFrom: '2026-12-01',
      weeklyGoal: 1,
      dailyGoal: 1,
      trainingDays: [1],
    })
    repo.goals.push({
      userId: 'u2',
      effectiveFrom: '2026-12-01',
      weeklyGoal: 1,
      dailyGoal: 1,
      trainingDays: [1],
    })
    const res = await withFaces()(event('DELETE /me', { sub: 'u1' }))
    expect(res.statusCode).toBe(204)
    expect(deleted).toEqual(['face-1'])
    expect(repo.profiles.has('u1')).toBe(false)
    expect(repo.profiles.has('u2')).toBe(true)
    expect(repo.goals.map((g) => g.userId)).toEqual(['u2'])
  })

  it('if the face delete fails, no records are deleted (retry is possible)', async () => {
    repo.profiles.set('u1', profile('u1', { faceId: 'face-1' }))
    const failing = makeProfileHandler(repo, () => NOW, {
      deleteFace: async () => {
        throw new Error('rk down')
      },
    })
    expect((await failing(event('DELETE /me', { sub: 'u1' }))).statusCode).toBe(500)
    expect(repo.profiles.has('u1')).toBe(true)
  })

  it('DELETE /me with no profile is still 204', async () => {
    expect((await withFaces()(event('DELETE /me', { sub: 'ghost' }))).statusCode).toBe(204)
  })
})

// ---------- body details and weight log (spec §6.8) ----------
// NOW is 2026-12-18 in Asia/Kolkata.

describe('PUT /profile body fields', () => {
  const put = (extra: object, sub = 'u1') =>
    handler(event('PUT /profile', { sub, body: { ...body, ...extra } }))

  it('saves and returns the four fields plus bmi; unset fields are null', async () => {
    const res = parse(
      await put({ heightCm: 175, weightKg: 70.5, birthYear: 1998, fitnessLevel: 'beginner' }),
    )
    expect(res.profile).toMatchObject({
      heightCm: 175,
      weightKg: 70.5,
      birthYear: 1998,
      fitnessLevel: 'beginner',
      bmi: 23,
    })
    const bare = parse(await put({}, 'u2')).profile
    expect(bare).toMatchObject({
      heightCm: null,
      weightKg: null,
      birthYear: null,
      fitnessLevel: null,
      bmi: null,
    })
  })

  it('omitted keeps the stored value; null clears it', async () => {
    await put({ heightCm: 175, weightKg: 70.5, fitnessLevel: 'advanced' })
    expect(parse(await put({})).profile).toMatchObject({
      heightCm: 175,
      weightKg: 70.5,
      fitnessLevel: 'advanced',
    })
    const cleared = parse(await put({ weightKg: null, fitnessLevel: null })).profile
    expect(cleared).toMatchObject({ heightCm: 175, weightKg: null, fitnessLevel: null, bmi: null })
    expect(repo.profiles.get('u1')).not.toHaveProperty('weightKg')
  })

  it('saving weightKg on the profile does not add a weight-log entry', async () => {
    await put({ weightKg: 70.5 })
    expect(repo.weights).toHaveLength(0)
  })

  it('bmi: born 2009 (17 this year) → null; born 2008 (18) → shown', async () => {
    expect(
      parse(await put({ heightCm: 170, weightKg: 60, birthYear: 2009 })).profile.bmi,
    ).toBeNull()
    expect(parse(await put({ birthYear: 2008 })).profile.bmi).toBe(20.8)
  })

  it.each([
    ['heightCm', 99.9],
    ['heightCm', 250.1],
    ['heightCm', 175.5],
    ['weightKg', 24.9],
    ['weightKg', 350.1],
    ['weightKg', 70.25],
    ['birthYear', 1924],
    ['birthYear', new Date().getUTCFullYear() - 12],
    ['birthYear', 1990.5],
    ['fitnessLevel', 'elite'],
  ])('%s = %s → 400 validation_failed', async (k, v) => {
    const res = await put({ [k]: v })
    expect(res.statusCode).toBe(400)
    expect(parse(res).error.code).toBe('validation_failed')
  })

  it('range edges are accepted', async () => {
    const res = await put({ heightCm: 100, weightKg: 350, birthYear: 1925 })
    expect(res.statusCode).toBe(200)
    expect(
      parse(await put({ heightCm: 250, weightKg: 25, birthYear: new Date().getUTCFullYear() - 13 }))
        .profile.heightCm,
    ).toBe(250)
  })

  it('GET /profile returns the body fields too', async () => {
    await put({ heightCm: 180, weightKg: 81 })
    expect(parse(await handler(event('GET /profile', { sub: 'u1' }))).profile).toMatchObject({
      heightCm: 180,
      weightKg: 81,
      bmi: 25,
    })
  })
})

describe('weight log', () => {
  const putW = (date: string, b: unknown, sub = 'u1') =>
    handler(event('PUT /weights/{date}', { sub, path: { date }, body: b }))
  const list = (sub = 'u1', query?: Record<string, string>) =>
    handler(event('GET /weights', { sub, ...(query && { query }) }))
  beforeEach(() => {
    repo.profiles.set('u1', profile('u1'))
    repo.profiles.set('u2', profile('u2'))
  })

  it.each(['GET /weights', 'PUT /weights/{date}', 'DELETE /weights/{date}'])(
    '%s without a sub → 401',
    async (route) => {
      expect(
        (await handler(event(route, { path: { date: '2026-12-18' }, body: { weightKg: 70 } })))
          .statusCode,
      ).toBe(401)
    },
  )

  it('409 profile_required for GET and PUT without a profile', async () => {
    expect(parse(await list('u3')).error.code).toBe('profile_required')
    expect(parse(await putW('2026-12-18', { weightKg: 70 }, 'u3')).error.code).toBe(
      'profile_required',
    )
  })

  it('PUT upserts one entry per date; GET lists oldest first', async () => {
    expect(parse(await putW('2026-12-18', { weightKg: 71 }))).toEqual({
      weight: { date: '2026-12-18', weightKg: 71 },
    })
    await putW('2026-12-01', { weightKg: 72.4 })
    await putW('2026-12-18', { weightKg: 70.6 })
    expect(parse(await list())).toEqual({
      weights: [
        { date: '2026-12-01', weightKg: 72.4 },
        { date: '2026-12-18', weightKg: 70.6 },
      ],
    })
  })

  it('date window: today and 365 days back are fine; tomorrow and 366 days back are not', async () => {
    expect((await putW('2026-12-18', { weightKg: 70 })).statusCode).toBe(200)
    expect((await putW('2025-12-18', { weightKg: 70 })).statusCode).toBe(200)
    for (const d of ['2026-12-19', '2025-12-17']) {
      const res = await putW(d, { weightKg: 70 })
      expect(res.statusCode).toBe(400)
      expect(parse(res).error.code).toBe('date_out_of_range')
    }
  })

  it.each([
    ['bad path date', '18-12-2026', { weightKg: 70 }],
    ['weight too low', '2026-12-18', { weightKg: 24.9 }],
    ['two decimals', '2026-12-18', { weightKg: 70.25 }],
    ['extra key', '2026-12-18', { weightKg: 70, userId: 'u2' }],
    ['date in body', '2026-12-18', { weightKg: 70, localDate: '2026-12-18' }],
  ])('PUT: %s → 400 validation_failed', async (_, date, b) => {
    const res = await putW(date, b)
    expect(res.statusCode).toBe(400)
    expect(parse(res).error.code).toBe('validation_failed')
  })

  it('GET: from after to, or a bad date → 400', async () => {
    expect((await list('u1', { from: '2026-12-10', to: '2026-12-01' })).statusCode).toBe(400)
    expect((await list('u1', { from: 'yesterday' })).statusCode).toBe(400)
  })

  it("own data only: GET and DELETE never touch another user's entries", async () => {
    await putW('2026-12-18', { weightKg: 70 }, 'u1')
    await putW('2026-12-18', { weightKg: 90 }, 'u2')
    expect(parse(await list('u1')).weights).toEqual([{ date: '2026-12-18', weightKg: 70 }])
    const del = await handler(
      event('DELETE /weights/{date}', { sub: 'u1', path: { date: '2026-12-18' } }),
    )
    expect(del.statusCode).toBe(204)
    expect(parse(await list('u2')).weights).toEqual([{ date: '2026-12-18', weightKg: 90 }])
    expect(parse(await list('u1')).weights).toEqual([])
  })

  it('DELETE is 204 when there was no entry; 400 for a bad date', async () => {
    expect(
      (await handler(event('DELETE /weights/{date}', { sub: 'u1', path: { date: '2026-12-01' } })))
        .statusCode,
    ).toBe(204)
    expect(
      (await handler(event('DELETE /weights/{date}', { sub: 'u1', path: { date: 'nope' } })))
        .statusCode,
    ).toBe(400)
  })

  it('DELETE /me removes the weight log and the body fields', async () => {
    await handler(
      event('PUT /profile', { sub: 'u1', body: { ...body, heightCm: 175, weightKg: 70 } }),
    )
    await putW('2026-12-18', { weightKg: 70 })
    await putW('2026-12-18', { weightKg: 90 }, 'u2')
    expect((await handler(event('DELETE /me', { sub: 'u1' }))).statusCode).toBe(204)
    expect(repo.weights.filter((w) => w.userId === 'u1')).toHaveLength(0)
    expect(repo.weights).toHaveLength(1)
    expect(repo.profiles.has('u1')).toBe(false)
  })
})
