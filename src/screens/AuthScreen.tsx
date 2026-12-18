import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/auth'
import { NeedsConfirmation } from '../auth/service'
import { PasswordInput } from '../components/PasswordInput'
import { authSchema, resetSchema } from '../forms/schemas'

type Mode = 'signup' | 'login' | 'confirm' | 'forgot' | 'reset'

const SENT = 'If that email has an account, we sent a code to it.'

/** Cognito reset errors in plain words. Never says whether an email has an account. */
const RESET_ERRORS: Record<string, string> = {
  CodeMismatchException: 'That code doesn’t match. Check the latest email and try again.',
  ExpiredCodeException: 'That code has expired. Ask for a new one.',
  LimitExceededException: 'Too many tries. Wait a few minutes, then try again.',
  TooManyRequestsException: 'Too many tries. Wait a few minutes, then try again.',
  InvalidPasswordException:
    'That password doesn’t meet the rules: 8+ characters with a capital, a lowercase letter, a number and a symbol.',
}

const input = 'rounded-lg border border-navy/20 bg-white p-3'

const SUBMIT: Record<Mode, string> = {
  signup: 'Sign up',
  login: 'Log in',
  confirm: 'Confirm',
  forgot: 'Send code',
  reset: 'Set new password',
}

export function AuthScreen() {
  const { service, setUser, checkOnboarded } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('signup')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Held in memory only between sign-up and the emailed code, so we can sign in straight after.
  const creds = useRef<{ email: string; password: string } | null>(null)
  const resetEmail = useRef('')

  function go(next: Mode) {
    setError(null)
    setNotice(null)
    setMode(next)
  }

  async function onReset(fd: FormData) {
    if (mode === 'forgot') {
      const email = authSchema.shape.email.safeParse(fd.get('email'))
      if (!email.success) throw new Error(email.error.issues[0]?.message ?? 'Enter a valid email')
      try {
        await service.resetPassword(email.data)
      } catch (e) {
        // An unknown email looks the same as a known one.
        if ((e as Error).name !== 'UserNotFoundException') throw e
      }
      resetEmail.current = email.data
      setMode('reset')
      return setNotice(SENT)
    }
    const parsed = resetSchema.safeParse({
      code: String(fd.get('code') ?? '').trim(),
      password: fd.get('password'),
    })
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check your details')
    try {
      await service.confirmResetPassword(resetEmail.current, parsed.data.code, parsed.data.password)
    } catch (e) {
      const name = (e as Error).name
      // A code for an email with no account simply "doesn't match".
      throw new Error(
        RESET_ERRORS[name === 'UserNotFoundException' ? 'CodeMismatchException' : name] ??
          (e as Error).message,
      )
    }
    go('login')
    setNotice('Password changed. Log in with your new password.')
  }

  async function finishSignIn(email: string, password: string, isNew: boolean) {
    await service.signIn(email, password)
    creds.current = null
    const onboarded = isNew ? false : await checkOnboarded()
    setUser({ email, onboarded })
    navigate(onboarded ? '/' : '/onboarding', { replace: true })
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    setError(null)
    setBusy(true)
    try {
      if (mode === 'forgot' || mode === 'reset') return await onReset(fd)
      if (mode === 'confirm') {
        const code = String(fd.get('code') ?? '').trim()
        if (!/^\d{6}$/.test(code)) throw new Error('Enter the 6-digit code from the email')
        if (!creds.current) throw new Error('Please sign up again')
        await service.confirmSignUp(creds.current.email, code)
        return await finishSignIn(creds.current.email, creds.current.password, true)
      }
      const parsed = authSchema.safeParse({ email: fd.get('email'), password: fd.get('password') })
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Check your details')
      const { email, password } = parsed.data
      if (mode === 'signup') {
        const { needsConfirmation } = await service.signUp(email, password)
        if (needsConfirmation) {
          creds.current = { email, password }
          return setMode('confirm')
        }
        return await finishSignIn(email, password, true)
      }
      await finishSignIn(email, password, false)
    } catch (err) {
      if (err instanceof NeedsConfirmation && mode === 'login') {
        creds.current = {
          email: String(fd.get('email')),
          password: String(fd.get('password')),
        }
        setMode('confirm')
      }
      const name = (err as Error | null)?.name ?? ''
      setNotice(null)
      setError(
        RESET_ERRORS[name] && (mode === 'forgot' || mode === 'reset')
          ? RESET_ERRORS[name]
          : err instanceof Error
            ? err.message
            : 'Sign-in failed',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <header>
        <h1 className="stat text-6xl">ARC</h1>
        <p>Don&apos;t just start your Winter Arc. Finish it.</p>
      </header>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        {mode === 'forgot' && (
          <p className="text-navy/70">
            Enter your email and we’ll send a code to reset your password.
          </p>
        )}
        {(mode === 'confirm' || mode === 'reset') && (
          <label className="flex flex-col gap-1">
            {mode === 'confirm' ? 'We emailed you a 6-digit code' : 'Code from the email'}
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              data-testid="auth-code"
              className={input}
            />
          </label>
        )}
        {(mode === 'signup' || mode === 'login' || mode === 'forgot') && (
          <label className="flex flex-col gap-1">
            Email
            <input
              name="email"
              type="email"
              autoComplete="email"
              data-testid="auth-email"
              className={input}
            />
          </label>
        )}
        {mode !== 'confirm' && mode !== 'forgot' && (
          <PasswordInput
            key={mode === 'reset' ? 'new' : 'current'}
            label={mode === 'reset' ? 'New password' : 'Password'}
            name="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            testId="auth-password"
            className={input}
          />
        )}
        {mode === 'reset' && (
          <p className="text-sm text-navy/70">
            8+ characters with a capital, a lowercase letter, a number and a symbol.
          </p>
        )}
        {notice && (
          <p role="status" data-testid="auth-notice" className="rounded-lg bg-action/10 p-3">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" data-testid="auth-error" className="text-ember">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          data-testid="auth-submit"
          className="rounded-lg bg-action p-3 font-semibold text-white disabled:opacity-60"
        >
          {SUBMIT[mode]}
        </button>
        {mode === 'login' && (
          <button
            type="button"
            data-testid="auth-forgot"
            onClick={() => go('forgot')}
            className="min-h-11 text-action"
          >
            Forgot password?
          </button>
        )}
        {mode === 'forgot' || mode === 'reset' ? (
          <button
            type="button"
            data-testid="auth-back"
            onClick={() => go('login')}
            className="min-h-11 text-action"
          >
            Back to log in
          </button>
        ) : (
          <button
            type="button"
            data-testid="auth-toggle"
            onClick={() => go(mode === 'signup' ? 'login' : 'signup')}
            className="min-h-11 text-action"
          >
            {mode === 'signup' ? 'Have an account? Log in' : 'New here? Sign up'}
          </button>
        )}
      </form>
      {/* Full page load: demo mode is read once when the app starts. */}
      <a
        href="/?demo=1"
        data-testid="try-demo"
        className="flex min-h-11 items-center justify-center rounded-lg border border-navy/20 font-semibold"
      >
        Try the demo with sample data
      </a>
    </main>
  )
}
