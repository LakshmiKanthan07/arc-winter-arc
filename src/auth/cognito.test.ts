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

const amplifyWith = (auth: Record<string, unknown>) =>
  (() => Promise.resolve([{ Amplify: { configure: vi.fn() } }, auth])) as never

test('stale tokens (UserAlreadyAuthenticated): sign out, then sign in once more', async () => {
  const signIn = vi
    .fn()
    .mockRejectedValueOnce(
      Object.assign(new Error('x'), { name: 'UserAlreadyAuthenticatedException' }),
    )
    .mockResolvedValueOnce({ isSignedIn: true, nextStep: { signInStep: 'DONE' } })
  const signOut = vi.fn().mockResolvedValue(undefined)
  const auth = cognitoAuth({}, amplifyWith({ signIn, signOut }))
  expect(await auth.signIn('a@b.co', 'Winter-arc1')).toEqual({ email: 'a@b.co' })
  expect(signOut).toHaveBeenCalledOnce()
  expect(signIn).toHaveBeenCalledTimes(2)
})

test('other sign-in errors are not retried', async () => {
  const signIn = vi
    .fn()
    .mockRejectedValue(Object.assign(new Error('x'), { name: 'NotAuthorizedException' }))
  const signOut = vi.fn()
  const auth = cognitoAuth({}, amplifyWith({ signIn, signOut }))
  await expect(auth.signIn('a@b.co', 'bad')).rejects.toMatchObject({
    name: 'NotAuthorizedException',
  })
  expect(signIn).toHaveBeenCalledOnce()
  expect(signOut).not.toHaveBeenCalled()
})

test('currentUser drops stale tokens when the user can’t be fetched', async () => {
  const signOut = vi.fn().mockResolvedValue(undefined)
  const fetchUserAttributes = vi.fn().mockRejectedValue(new Error('expired'))
  const auth = cognitoAuth({}, amplifyWith({ fetchUserAttributes, signOut }))
  expect(await auth.currentUser()).toBeNull()
  expect(signOut).toHaveBeenCalledOnce()
})
