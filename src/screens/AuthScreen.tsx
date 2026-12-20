import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/auth'
import { authErrorText, FormError } from '../auth/errors'
import { NeedsConfirmation } from '../auth/service'
import { PasswordInput } from '../components/PasswordInput'
import { clearDemo, isDemo } from '../demo'
import { authSchema, resetSchema } from '../forms/schemas'

type Mode = 'signup' | 'login' | 'confirm' | 'forgot' | 'reset'

/** Same words whether or not the email has an account (no account enumeration). */
const SENT = 'If an account exists for that email, we’ve sent a reset code.'
const RESENT = 'If that email still needs confirming, we’ve sent a new code.'

const input = 'rounded-lg border border-muted/60 bg-canvas p-3'

const SUBMIT: Record<Mode, string> = {
  signup: 'Sign up',
  login: 'Log in',
  confirm: 'Confirm',
  forgot: 'Send code',
  reset: 'Set new password',
}

/** The button says what's happening for the whole wait (download, Cognito, profile check). */
const BUSY: Record<Mode, string> = {
  signup: 'Signing up…',
  login: 'Logging in…',
  confirm: 'Confirming…',
  forgot: 'Sending…',
  reset: 'Saving…',
}

/** Cognito's error names, e.g. UserNotFoundException. */
const cognitoName = (e: unknown) => {
  const n = (e as { name?: unknown } | null)?.name
  return typeof n === 'string' && n.endsWith('Exception') ? n : null
}

export function AuthScreen() {
  // Demo mode is signed in as the sample user; real accounts only after Exit demo.
  if (isDemo()) return <DemoAuthNotice />
  return <AuthForms />
}

function DemoAuthNotice() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <h1 className="stat text-6xl">ARC</h1>
      <p role="status" data-testid="auth-demo-notice">
        You’re in demo mode. Exit demo to sign up or log in.
      </p>
      {/* Full page load: demo mode is read once when the app starts. */}
      <a
        href="/auth?demo=0"
        onClick={clearDemo}
        data-testid="auth-exit-demo"
        className="flex min-h-11 items-center justify-center rounded-lg bg-primary font-semibold text-canvas"
      >
        Exit demo
      </a>
    </main>
  )
}

function AuthForms() {
  const { service, setUser, checkOnboarded } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('signup')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** Sign-up hit an existing email: offer the confirm step instead. */
  const [existing, setExisting] = useState(false)
  // Held in memory only between sign-up and the emailed code, so we can sign in straight after.
  const creds = useRef<{ email: string; password: string } | null>(null)
  const [codeEmail, setCodeEmail] = useState('') // shown on the confirm step
  const hold = (email: string, password: string) => {
    creds.current = { email, password }
    setCodeEmail(email)
  }
  const resetEmail = useRef('')

  function go(next: Mode) {
    setError(null)
    setNotice(null)
    setExisting(false)
    setMode(next)
  }

  async function resend() {
    if (!creds.current) return
    try {
      await service.resendSignUpCode(creds.current.email)
    } catch (e) {
      // No account, or already confirmed: same words either way.
      if (!cognitoName(e)) throw e
    }
    setNotice(RESENT)
  }

  /** The confirm step for this email, with a fresh code on its way. */
  async function toConfirm(email: string, password: string) {
    hold(email, password)
    go('confirm')
    await resend()
  }

  async function onReset(fd: FormData) {
    if (mode === 'forgot') {
      const email = authSchema.shape.email.safeParse(fd.get('email'))
      if (!email.success)
        throw new FormError(email.error.issues[0]?.message ?? 'Enter a valid email')
      try {
        await service.resetPassword(email.data)
      } catch (e) {
        // Unknown email, unverified email or success all read the same.
        if (!cognitoName(e)) throw e
      }
      resetEmail.current = email.data
      setMode('reset')
      return setNotice(SENT)
    }
    const parsed = resetSchema.safeParse({
      code: String(fd.get('code') ?? '').trim(),
      password: fd.get('password'),
    })
    if (!parsed.success)
      throw new FormError(parsed.error.issues[0]?.message ?? 'Check your details')
    await service.confirmResetPassword(resetEmail.current, parsed.data.code, parsed.data.password)
    go('login')
    setNotice('Password changed. Log in with your new password.')
  }

  async function finishSignIn(email: string, password: string, isNew: boolean) {
    await service.signIn(email, password)
    creds.current = null
    clearDemo()
    // Signed in already: a slow or failing profile check must not turn that into an error.
    // Home has its own loading and retry states.
    const onboarded = isNew ? false : await checkOnboarded().catch(() => true)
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
        if (!/^\d{6}$/.test(code)) throw new FormError('Enter the 6-digit code from the email')
        if (!creds.current) throw new FormError('Please sign up again')
        const { email, password } = creds.current
        await service.confirmSignUp(email, code)
        try {
          return await finishSignIn(email, password, true)
        } catch {
          // Confirmed, but the password typed earlier didn't sign in (e.g. an older account).
          go('login')
          return setNotice('Email confirmed. Log in to carry on.')
        }
      }
      const parsed = authSchema.safeParse({ email: fd.get('email'), password: fd.get('password') })
      if (!parsed.success)
        throw new FormError(parsed.error.issues[0]?.message ?? 'Check your details')
      const { email, password } = parsed.data
      if (mode === 'signup') {
        let needsConfirmation: boolean
        try {
          ;({ needsConfirmation } = await service.signUp(email, password))
        } catch (err) {
          if (cognitoName(err) !== 'UsernameExistsException') throw err
          hold(email, password)
          setExisting(true)
          throw err
        }
        if (needsConfirmation) {
          hold(email, password)
          return setMode('confirm')
        }
        return await finishSignIn(email, password, true)
      }
      try {
        await finishSignIn(email, password, false)
      } catch (err) {
        if (err instanceof NeedsConfirmation || cognitoName(err) === 'UserNotConfirmedException')
          return await toConfirm(email, password)
        throw err
      }
    } catch (err) {
      setNotice(null)
      setError(authErrorText(err, mode === 'forgot' ? 'reset' : mode))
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
          <p className="text-muted">
            Enter your email and we’ll send a code to reset your password.
          </p>
        )}
        {(mode === 'confirm' || mode === 'reset') && (
          <label className="flex flex-col gap-1">
            {mode === 'confirm'
              ? `We emailed a 6-digit code to ${codeEmail}`
              : 'Code from the email'}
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
          <p className="text-sm text-muted">
            8+ characters with a capital, a lowercase letter, a number and a symbol.
          </p>
        )}
        {notice && (
          <p role="status" data-testid="auth-notice" className="rounded-lg bg-primary/10 p-3">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" data-testid="auth-error" className="text-secondary">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          aria-busy={busy}
          data-testid="auth-submit"
          className="rounded-lg bg-primary p-3 font-semibold text-canvas disabled:opacity-60"
        >
          {busy ? BUSY[mode] : SUBMIT[mode]}
        </button>
        {mode === 'confirm' && (
          <button
            type="button"
            data-testid="auth-resend"
            disabled={busy}
            onClick={() => {
              setError(null)
              resend().catch((e: unknown) => setError(authErrorText(e, 'resend')))
            }}
            className="min-h-11 text-primary"
          >
            Resend code
          </button>
        )}
        {existing && mode === 'signup' && (
          <button
            type="button"
            data-testid="auth-confirm-existing"
            onClick={() => {
              const c = creds.current
              if (c) toConfirm(c.email, c.password).catch(() => {})
            }}
            className="min-h-11 font-semibold text-primary"
          >
            Already signed up? Confirm your email
          </button>
        )}
        {mode === 'login' && (
          <button
            type="button"
            data-testid="auth-forgot"
            onClick={() => go('forgot')}
            className="min-h-11 text-primary"
          >
            Forgot password?
          </button>
        )}
        {mode === 'forgot' || mode === 'reset' ? (
          <button
            type="button"
            data-testid="auth-back"
            onClick={() => go('login')}
            className="min-h-11 text-primary"
          >
            Back to log in
          </button>
        ) : (
          <button
            type="button"
            data-testid="auth-toggle"
            onClick={() => go(mode === 'signup' ? 'login' : 'signup')}
            className="min-h-11 text-primary"
          >
            {mode === 'signup' ? 'Have an account? Log in' : 'New here? Sign up'}
          </button>
        )}
      </form>
      {/* Full page load: demo mode is read once when the app starts. */}
      <a
        href="/?demo=1"
        data-testid="try-demo"
        className="flex min-h-11 items-center justify-center rounded-lg border border-muted/60 font-semibold"
      >
        Try the demo with sample data
      </a>
    </main>
  )
}
