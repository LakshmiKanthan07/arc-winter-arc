// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import { MOCK_RESET_CODE, mockAuth } from '../auth/service'
import { renderAt } from '../test-utils'

afterEach(cleanup)
beforeEach(() => sessionStorage.clear())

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
    /If an account exists for that email, we’ve sent a reset code/,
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

const cognito = (name: string) => () =>
  Promise.reject(Object.assign(new Error('Cognito raw: User does not exist.'), { name }))

test('forgot password: an unverified email (InvalidParameter) reads the same as success', async () => {
  const auth = mockAuth()
  auth.resetPassword = cognito('InvalidParameterException')
  await toResetScreen(auth)
  expect(screen.queryByTestId('auth-error')).toBeNull()
  expect(screen.getByTestId('auth-code')).toBeTruthy()
})

test('log in with wrong details: a fixed message, never Cognito’s text', async () => {
  const auth = mockAuth()
  auth.signIn = cognito('UserNotFoundException')
  renderAt('/auth', undefined, null, auth)
  fireEvent.click(screen.getByTestId('auth-toggle'))
  type('auth-email', 'asha@example.com')
  type('auth-password', 'Winter-arc1')
  submit()
  expect((await screen.findByTestId('auth-error')).textContent).toBe('Incorrect email or password.')
})

test('log in to an unconfirmed account goes to the confirm step and sends a new code', async () => {
  const auth = mockAuth()
  auth.signIn = cognito('UserNotConfirmedException')
  const resend = vi.spyOn(auth, 'resendSignUpCode')
  renderAt('/auth', undefined, null, auth)
  fireEvent.click(screen.getByTestId('auth-toggle'))
  type('auth-email', 'asha@example.com')
  type('auth-password', 'Winter-arc1')
  submit()
  expect(await screen.findByText(/6-digit code to asha@example.com/)).toBeTruthy()
  expect(resend).toHaveBeenCalledWith('asha@example.com')
  fireEvent.click(screen.getByTestId('auth-resend'))
  expect(resend).toHaveBeenCalledTimes(2)
  expect((await screen.findByTestId('auth-notice')).textContent).toMatch(/sent a new code/)
})

test('sign-up with an existing email offers the confirm step with resend', async () => {
  const auth = mockAuth()
  auth.signUp = cognito('UsernameExistsException')
  auth.resendSignUpCode = cognito('UserNotFoundException') // never revealed
  renderAt('/auth', undefined, null, auth)
  type('auth-email', 'asha@example.com')
  type('auth-password', 'Winter-arc1')
  submit()
  expect((await screen.findByTestId('auth-error')).textContent).toBe(
    'That email is already signed up.',
  )
  fireEvent.click(screen.getByTestId('auth-confirm-existing'))
  expect((await screen.findByTestId('auth-notice')).textContent).toMatch(/sent a new code/)
  expect(screen.getByTestId('auth-resend')).toBeTruthy()
  expect(screen.queryByTestId('auth-error')).toBeNull()
})

test('in demo mode the auth screen has no forms, only Exit demo (which clears the flag)', () => {
  sessionStorage.setItem('arc:demo', '1')
  renderAt('/auth', undefined, null)
  expect(screen.getByTestId('auth-demo-notice').textContent).toMatch(
    /Exit demo to sign up or log in/,
  )
  expect(screen.queryByTestId('auth-email')).toBeNull()
  const exit = screen.getByTestId('auth-exit-demo')
  expect(exit.getAttribute('href')).toBe('/auth?demo=0')
  exit.addEventListener('click', (e) => e.preventDefault()) // jsdom can't navigate
  fireEvent.click(exit)
  expect(sessionStorage.getItem('arc:demo')).toBeNull()
})

test('the Log in button says "Logging in…" for the whole wait', async () => {
  const auth = mockAuth()
  let finish = () => {}
  auth.signIn = (email) =>
    new Promise((ok) => {
      finish = () => ok({ email })
    })
  renderAt('/auth', undefined, null, auth)
  fireEvent.click(screen.getByTestId('auth-toggle'))
  type('auth-email', 'asha@example.com')
  type('auth-password', 'Winter-arc1')
  submit()
  expect((await screen.findByText('Logging in…')).getAttribute('aria-busy')).toBe('true')
  finish()
  expect(await screen.findByTestId('nav-home')).toBeTruthy()
})

test('a failing profile check after a good sign-in still signs in (no error)', async () => {
  const api = mockClient({ delayMs: 0 })
  api.getProfile = () => Promise.reject(new Error('cold start timeout'))
  renderAt('/auth', api, null)
  fireEvent.click(screen.getByTestId('auth-toggle'))
  type('auth-email', 'asha@example.com')
  type('auth-password', 'Winter-arc1')
  submit()
  expect(await screen.findByTestId('nav-home')).toBeTruthy()
  expect(screen.queryByTestId('auth-error')).toBeNull()
})
