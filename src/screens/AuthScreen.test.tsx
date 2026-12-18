// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { MOCK_RESET_CODE, mockAuth } from '../auth/service'
import { renderAt } from '../test-utils'

afterEach(cleanup)

const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } })
const submit = () => fireEvent.click(screen.getByTestId('auth-submit'))

/** Log in → Forgot password? → email sent → the code + new password screen. */
async function toResetScreen(auth = mockAuth()) {
  renderAt('/auth', undefined, null, auth)
  fireEvent.click(await screen.findByTestId('auth-toggle')) // to Log in
  fireEvent.click(screen.getByTestId('auth-forgot'))
  type('auth-email', 'asha@example.com')
  submit()
  expect((await screen.findByTestId('auth-notice')).textContent).toMatch(
    /If that email has an account, we sent a code/,
  )
  return auth
}

test('forgot password: code + new password resets it, then back to log in', async () => {
  const auth = mockAuth()
  const reset = vi.spyOn(auth, 'resetPassword')
  const confirm = vi.spyOn(auth, 'confirmResetPassword')
  await toResetScreen(auth)
  expect(reset).toHaveBeenCalledWith('asha@example.com')
  type('auth-code', MOCK_RESET_CODE)
  type('auth-password', 'Winter-arc1')
  submit()
  expect((await screen.findByTestId('auth-notice')).textContent).toMatch(/Password changed/)
  expect(confirm).toHaveBeenCalledWith('asha@example.com', MOCK_RESET_CODE, 'Winter-arc1')
  expect(screen.getByTestId('auth-submit').textContent).toBe('Log in')
})

test('forgot password: a wrong code says so in plain words', async () => {
  await toResetScreen()
  type('auth-code', '654321')
  type('auth-password', 'Winter-arc1')
  submit()
  expect((await screen.findByTestId('auth-error')).textContent).toMatch(/code doesn’t match/)
})

test('forgot password: an unknown email gets the same message as a known one', async () => {
  const auth = mockAuth()
  auth.resetPassword = () =>
    Promise.reject(
      Object.assign(new Error('Username/client id combination not found.'), {
        name: 'UserNotFoundException',
      }),
    )
  await toResetScreen(auth)
  expect(screen.queryByTestId('auth-error')).toBeNull()
})

test('forgot password: the new password must meet the pool policy and the code is 6 digits', async () => {
  const auth = mockAuth()
  const confirm = vi.spyOn(auth, 'confirmResetPassword')
  await toResetScreen(auth)
  type('auth-code', '12')
  type('auth-password', 'Winter-arc1')
  submit()
  expect((await screen.findByTestId('auth-error')).textContent).toMatch(/6-digit code/)
  type('auth-code', MOCK_RESET_CODE)
  type('auth-password', 'winterarc1!')
  submit()
  expect((await screen.findByTestId('auth-error')).textContent).toMatch(/capital/)
  expect(confirm).not.toHaveBeenCalled()
})

test('forgot password: too many tries and expired codes read plainly', async () => {
  const auth = mockAuth()
  const fail = (name: string) => () => Promise.reject(Object.assign(new Error('x'), { name }))
  auth.confirmResetPassword = fail('ExpiredCodeException')
  await toResetScreen(auth)
  type('auth-code', MOCK_RESET_CODE)
  type('auth-password', 'Winter-arc1')
  submit()
  expect((await screen.findByTestId('auth-error')).textContent).toMatch(/expired/)
  auth.confirmResetPassword = fail('LimitExceededException')
  submit()
  expect((await screen.findByText(/Too many tries/)).getAttribute('data-testid')).toBe('auth-error')
})

test('every password field (sign up, log in, new password) has the show-password toggle', async () => {
  await toResetScreen()
  expect(screen.getByTestId('auth-password-toggle').getAttribute('aria-label')).toBe(
    'Show password',
  )
  fireEvent.click(screen.getByTestId('auth-back'))
  expect(screen.getByTestId('auth-password-toggle')).toBeTruthy()
  fireEvent.click(screen.getByTestId('auth-toggle')) // sign up
  expect(screen.getByTestId('auth-password-toggle')).toBeTruthy()
})

test('the auth screen links to the demo (a full page load so demo mode switches on)', () => {
  renderAt('/auth', undefined, null)
  expect(screen.getByTestId('try-demo').getAttribute('href')).toBe('/?demo=1')
})
