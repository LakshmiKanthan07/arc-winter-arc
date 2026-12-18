// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { cognitoAuth } from './cognito'
import { AppUpdated } from './service'

const chunk404 = () =>
  Promise.reject(new TypeError('Failed to fetch dynamically imported module: /assets/esm-x.js'))

beforeEach(() => {
  sessionStorage.clear()
  vi.restoreAllMocks()
})

test('a missing auth chunk reloads once, then says the app was updated (never the module URL)', async () => {
  const reload = vi.fn()
  Object.defineProperty(window, 'location', {
    value: { ...window.location, reload },
    configurable: true,
  })
  const auth = cognitoAuth({}, chunk404)
  const first = auth.signIn('a@b.co', 'Winter-arc1')
  await expect(first).rejects.toBeInstanceOf(AppUpdated)
  expect(reload).toHaveBeenCalledTimes(1)
  // Second failure within a minute: no reload loop, same plain message.
  const second = auth.signIn('a@b.co', 'Winter-arc1')
  await expect(second).rejects.toThrow('The app was updated. Please reload the page.')
  await expect(second).rejects.not.toThrow(/assets|dynamically/)
  expect(reload).toHaveBeenCalledTimes(1)
})

test('a failed load is not cached: the next call tries the import again', async () => {
  const load = vi
    .fn<() => ReturnType<typeof chunk404>>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce([
      { Amplify: { configure: vi.fn() } },
      { fetchUserAttributes: async () => ({ email: 'a@b.co' }) },
    ] as never)
  const auth = cognitoAuth({}, load as never)
  await expect(auth.getToken()).rejects.toThrow('offline')
  expect(await auth.currentUser()).toEqual({ email: 'a@b.co' })
  expect(load).toHaveBeenCalledTimes(2)
})
