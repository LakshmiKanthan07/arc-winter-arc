import { afterEach, expect, test, vi } from 'vitest'
import { getPosition, POSITION_TIMEOUT_MS, POSITION_TIMEOUT_TEXT } from './geo'

afterEach(() => vi.useRealTimers())

test('an unanswered permission prompt gives up after our own timer', async () => {
  vi.useFakeTimers()
  const geo = { getCurrentPosition: vi.fn() } as unknown as Geolocation // never calls back
  const p = getPosition(geo)
  const caught = p.catch((e: Error) => e.message)
  vi.advanceTimersByTime(POSITION_TIMEOUT_MS - 1)
  await Promise.resolve()
  vi.advanceTimersByTime(1)
  expect(await caught).toBe(POSITION_TIMEOUT_TEXT)
})

test('a position in time resolves and the timer does not fire later', async () => {
  vi.useFakeTimers()
  const geo = {
    getCurrentPosition: (ok: PositionCallback) =>
      ok({ coords: { latitude: 1, longitude: 2, accuracy: 10 } } as GeolocationPosition),
  } as unknown as Geolocation
  await expect(getPosition(geo)).resolves.toEqual({ lat: 1, lng: 2, accuracyM: 10 })
  expect(vi.getTimerCount()).toBe(0)
})
