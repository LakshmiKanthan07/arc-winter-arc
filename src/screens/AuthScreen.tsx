import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/auth'
import { NeedsConfirmation } from '../auth/service'
import { authSchema } from '../forms/schemas'

type Mode = 'signup' | 'login' | 'confirm'

const input = 'rounded-lg border border-navy/20 bg-white p-3'

export function AuthScreen() {
  const { service, setUser, checkOnboarded } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<Mode>('signup')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Held in memory only between sign-up and the emailed code, so we can sign in straight after.
  const creds = useRef<{ email: string; password: string } | null>(null)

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
      setError(err instanceof Error ? err.message : 'Sign-in failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 p-6">
      <header>
        <h1 className="font-heading text-5xl font-bold uppercase">ARC</h1>
        <p>Don&apos;t just start your Winter Arc. Finish it.</p>
      </header>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        {mode === 'confirm' ? (
          <label className="flex flex-col gap-1">
            We emailed you a 6-digit code
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              data-testid="auth-code"
              className={input}
            />
          </label>
        ) : (
          <>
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
            <label className="flex flex-col gap-1">
              Password
              <input
                name="password"
                type="password"
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                data-testid="auth-password"
                className={input}
              />
            </label>
          </>
        )}
        {error && (
          <p role="alert" data-testid="auth-error" className="text-fire">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          data-testid="auth-submit"
          className="rounded-lg bg-action p-3 font-semibold text-white disabled:opacity-60"
        >
          {mode === 'signup' ? 'Sign up' : mode === 'login' ? 'Log in' : 'Confirm'}
        </button>
        <button
          type="button"
          data-testid="auth-toggle"
          onClick={() => {
            setError(null)
            setMode(mode === 'signup' ? 'login' : 'signup')
          }}
          className="text-action"
        >
          {mode === 'signup' ? 'Have an account? Log in' : 'New here? Sign up'}
        </button>
      </form>
    </main>
  )
}
