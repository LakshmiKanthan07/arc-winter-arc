import { AppUpdated, NeedsConfirmation } from './service'

/** Our own form message: safe to show as written. */
export class FormError extends Error {
  name = 'FormError'
}

export type AuthStep = 'signup' | 'login' | 'confirm' | 'reset' | 'resend'

const TOO_MANY = 'Too many tries. Wait a few minutes, then try again.'
const BAD_CODE = 'That code doesn’t match. Check the latest email and try again.'
const BAD_LOGIN = 'Incorrect email or password.'

const BY_NAME: Record<string, string> = {
  CodeMismatchException: BAD_CODE,
  ExpiredCodeException: 'That code has expired. Ask for a new one.',
  LimitExceededException: TOO_MANY,
  TooManyRequestsException: TOO_MANY,
  TooManyFailedAttemptsException: TOO_MANY,
  InvalidPasswordException:
    'That password doesn’t meet the rules: 8+ characters with a capital, a lowercase letter, a number and a symbol.',
  UsernameExistsException: 'That email is already signed up.',
  InvalidParameterException: 'Check your details and try again.',
  NetworkError: 'Couldn’t reach ARC. Check your connection and try again.',
  PasswordResetRequiredException: 'Reset your password to log in. Tap Forgot password? below.',
  UserAlreadyAuthenticatedException:
    'Couldn’t switch accounts on this device. Reload the page and try again.',
}

/**
 * The one place auth errors become words. Cognito's own message is never shown (it can say
 * whether an email has an account); unknown errors get a fixed sentence.
 */
export function authErrorText(e: unknown, step: AuthStep): string {
  if (e instanceof FormError || e instanceof AppUpdated || e instanceof NeedsConfirmation)
    return e.message
  const name = (e as { name?: unknown } | null)?.name
  if (name === 'NotAuthorizedException' || name === 'UserNotFoundException') {
    if (step === 'login') return BAD_LOGIN
    if (step === 'confirm' && name === 'NotAuthorizedException')
      return 'This email is already confirmed. Log in instead.'
    if (step === 'reset' || step === 'confirm') return BAD_CODE
  }
  if (typeof name === 'string' && BY_NAME[name]) return BY_NAME[name]
  if (e instanceof TypeError) return BY_NAME.NetworkError // fetch failed
  // Name only (no message, no email) so the next unknown error can be diagnosed.
  if (import.meta.env.DEV) console.warn('unmapped auth error', name)
  return 'Something went wrong. Try again.'
}
