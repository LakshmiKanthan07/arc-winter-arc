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
