import { expect, test } from 'vitest'
import { authErrorText, FormError } from './errors'
import { AppUpdated } from './service'

const cognito = (name: string, message = 'Cognito internals: User does not exist.') =>
  Object.assign(new Error(message), { name })

test('wrong log-in details read the same whether or not the account exists', () => {
  expect(authErrorText(cognito('NotAuthorizedException'), 'login')).toBe(
    'Incorrect email or password.',
  )
  expect(authErrorText(cognito('UserNotFoundException'), 'login')).toBe(
    'Incorrect email or password.',
  )
})

test("Cognito's own message is never shown", () => {
  for (const step of ['signup', 'login', 'confirm', 'reset', 'resend'] as const) {
    for (const name of ['UserNotFoundException', 'InvalidParameterException', 'WeirdException'])
      expect(authErrorText(cognito(name), step)).not.toMatch(/Cognito internals/)
    expect(authErrorText(new Error('raw library text'), step)).toBe(
      'Something went wrong. Try again.',
    )
  }
})

test('our own messages and the app-updated notice pass through', () => {
  expect(authErrorText(new FormError('Enter a valid email'), 'login')).toBe('Enter a valid email')
  expect(authErrorText(new AppUpdated(), 'login')).toMatch(/app was updated/)
  expect(authErrorText(new TypeError('Failed to fetch'), 'login')).toMatch(/connection/)
})

test('password-reset-required and a stuck session read plainly', () => {
  expect(authErrorText(cognito('PasswordResetRequiredException'), 'login')).toMatch(
    /Reset your password to log in/,
  )
  expect(authErrorText(cognito('UserAlreadyAuthenticatedException'), 'login')).toMatch(
    /Reload the page/,
  )
})
