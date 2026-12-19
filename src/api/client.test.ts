import { afterEach, expect, test, vi } from 'vitest'
import { CHECKIN_TIMEOUT_MS, httpClient } from './client'

afterEach(() => vi.unstubAllGlobals())

test('POST /checkins has a timeout and a slow answer reads plainly', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(() =>
    Promise.reject(Object.assign(new Error('signal timed out'), { name: 'TimeoutError' })),
  )
  vi.stubGlobal('fetch', fetch)
  const api = httpClient('https://api.test', async () => 't')
  await expect(api.postCheckIn({ lat: 1, lng: 2, accuracyM: 10 })).rejects.toMatchObject({
    code: 'timeout',
    message: 'ARC took too long to answer. Try again in a moment.',
  })
  expect(fetch.mock.calls[0]![1]!.signal).toBeInstanceOf(AbortSignal)
  expect(CHECKIN_TIMEOUT_MS).toBe(10_000)
})

test('§6.9 v1.16: GET /profile merges currentGoal/pendingGoal; PUT /goals sends no dailyGoal', async () => {
  const calls: { url: string; init: RequestInit }[] = []
  const goal = {
    effectiveFrom: '2026-12-21',
    weeklyGoal: 3,
    dailyGoal: 5,
    trainingDays: [1],
    plan: null,
  }
  globalThis.fetch = vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    const body = url.endsWith('/profile')
      ? { profile: { name: 'A' }, currentGoal: goal, pendingGoal: null }
      : { currentGoal: goal, pendingGoal: goal }
    return new Response(JSON.stringify(body), { status: 200 })
  }) as unknown as typeof fetch
  const api = httpClient('https://api.test', async () => 't')
  expect(await api.getProfile()).toMatchObject({ name: 'A', currentGoal: goal, pendingGoal: null })
  const plan = {
    weeklyGoal: 1,
    trainingDays: [1],
    plan: [{ exercise: 'squat' as const, sets: 2, reps: 8 }],
  }
  expect(await api.putGoals(plan)).toEqual({ currentGoal: goal, pendingGoal: goal })
  expect(JSON.parse(String(calls[1]!.init.body))).toEqual(plan)
})
