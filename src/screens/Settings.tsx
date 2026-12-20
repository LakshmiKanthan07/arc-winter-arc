import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useApi } from '../api/context'
import { useAuth } from '../auth/auth'
import { AboutYouCard } from '../components/AboutYouCard'
import { PlanCard } from '../components/PlanCard'
import { AsyncView } from '../components/AsyncView'
import { exitDemo, isDemo } from '../demo'
import { errorText } from '../lib/geo'
import { clearLocal, pendingSets } from '../lib/todaySets'
import { localDate } from '../forms/schemas'
import { plural } from '../lib/recap'
import { addDays } from '../../shared/rules/dates'

/** Settings (spec §8, F17): account, setup, delete all data, sign out. */
export function Settings() {
  const api = useApi()
  const { service, user, setUser } = useAuth()
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState<'all' | 'sign-out' | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function act(fn: () => Promise<void>, done: string) {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      setMsg(done)
    } catch (e) {
      setMsg(errorText(e))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  const deleteAll = () =>
    act(async () => {
      await api.deleteMe()
      await service.deleteAccount()
      clearLocal()
      setUser(null)
      navigate('/auth', { replace: true })
    }, 'All your data was deleted.')

  // Sets still queued on this phone for a day that can be logged; signing out wipes them.
  const today = localDate()
  const unsaved = pendingSets(today).length + pendingSets(addDays(today, -1)).length

  const askSignOut = () => {
    if (isDemo()) return exitDemo() // signing out of the sample user just leaves demo mode
    if (unsaved > 0) return setConfirm('sign-out')
    return signOut()
  }

  const signOut = async () => {
    await service.signOut()
    clearLocal()
    setUser(null)
    navigate('/auth', { replace: true })
  }

  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="stat text-5xl">Settings</h1>

      <article className="rounded-xl bg-surface p-4" data-testid="account-card">
        <h2 className="font-semibold">Account</h2>
        <AsyncView load={api.getProfile}>
          {(profile) => (
            <p className="stat mt-2 text-3xl wrap-anywhere" data-testid="account-name">
              {profile.name}
            </p>
          )}
        </AsyncView>
        {/* The email comes from sign-in, so it shows even if the profile can't load. */}
        <p className="mt-1 text-sm break-all text-muted" data-testid="account-email">
          {user?.email}
        </p>
      </article>

      <Link
        to="/setup"
        data-testid="settings-setup"
        className="rounded-xl bg-surface p-4 font-semibold"
      >
        Gym location
        <span className="block text-sm font-normal text-muted">
          Reset your gym, or turn location on or off
        </span>
      </Link>

      <PlanCard />

      <AboutYouCard />

      <Danger
        title="Delete all my data"
        body="Deletes your profile, body details and weight log, goals, workouts, check-ins, suggestions, group memberships and account. This can’t be undone."
        confirmText="Yes, delete everything"
        open={confirm === 'all'}
        busy={busy}
        onAsk={() => setConfirm('all')}
        onCancel={() => setConfirm(null)}
        onConfirm={deleteAll}
        testId="delete-all"
      />

      {msg && (
        <p role="status" data-testid="settings-message">
          {msg}
        </p>
      )}

      {confirm === 'sign-out' ? (
        <Danger
          title="Sign out"
          body={`You have ${plural(unsaved, 'unsaved set')}. Sign out and lose ${unsaved === 1 ? 'it' : 'them'}?`}
          confirmText="Yes, sign out"
          open
          busy={busy}
          onAsk={askSignOut}
          onCancel={() => setConfirm(null)}
          onConfirm={signOut}
          testId="sign-out"
        />
      ) : (
        <button
          type="button"
          onClick={askSignOut}
          data-testid="sign-out"
          className="font-semibold text-primary"
        >
          Sign out
        </button>
      )}
    </section>
  )
}

function Danger(p: {
  title: string
  body: string
  confirmText: string
  open: boolean
  busy: boolean
  onAsk(): void
  onCancel(): void
  onConfirm(): void
  testId: string
}) {
  return (
    <article className="rounded-xl bg-surface p-4">
      <h2 className="font-semibold">{p.title}</h2>
      <p className="mt-1 text-sm text-muted">{p.body}</p>
      {p.open ? (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            disabled={p.busy}
            onClick={p.onConfirm}
            data-testid={`${p.testId}-confirm`}
            className="min-h-11 flex-1 rounded-lg bg-secondary font-semibold text-canvas disabled:opacity-60"
          >
            {p.busy ? 'Working…' : p.confirmText}
          </button>
          <button type="button" onClick={p.onCancel} className="min-h-11 px-3 font-semibold">
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={p.onAsk}
          data-testid={p.testId}
          className="mt-3 min-h-11 rounded-lg border border-secondary px-4 font-semibold text-secondary"
        >
          {p.title}
        </button>
      )}
    </article>
  )
}
