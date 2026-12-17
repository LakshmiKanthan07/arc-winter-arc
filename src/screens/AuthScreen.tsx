import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useAuth } from '../auth/auth'
import { authSchema } from '../forms/schemas'

export function AuthScreen() {
  const { service, setUser } = useAuth()
  const navigate = useNavigate()
  const [mode, setMode] = useState<'signup' | 'login'>('signup')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const parsed = authSchema.safeParse({ email: fd.get('email'), password: fd.get('password') })
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Check your details')
    setError(null)
    setBusy(true)
    try {
      const { email, password } = parsed.data
      const user =
        mode === 'signup'
          ? await service.signUp(email, password)
          : await service.signIn(email, password)
      setUser(user)
      navigate(user.onboarded ? '/' : '/onboarding', { replace: true })
    } catch (err) {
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
        <label className="flex flex-col gap-1">
          Email
          <input
            name="email"
            type="email"
            autoComplete="email"
            data-testid="auth-email"
            className="rounded-lg border border-navy/20 bg-white p-3"
          />
        </label>
        <label className="flex flex-col gap-1">
          Password
          <input
            name="password"
            type="password"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            data-testid="auth-password"
            className="rounded-lg border border-navy/20 bg-white p-3"
          />
        </label>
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
          {mode === 'signup' ? 'Sign up' : 'Log in'}
        </button>
        <button
          type="button"
          data-testid="auth-toggle"
          onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}
          className="text-action"
        >
          {mode === 'signup' ? 'Have an account? Log in' : 'New here? Sign up'}
        </button>
      </form>
    </main>
  )
}
