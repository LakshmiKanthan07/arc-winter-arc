import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useApi } from '../api/context'
import { useAuth } from '../auth/auth'
import { AboutYouCard } from '../components/AboutYouCard'
import { PlanCard } from '../components/PlanCard'
import { AsyncView } from '../components/AsyncView'
import { exitDemo, isDemo } from '../demo'
import { errorText } from '../lib/geo'
import { clearLocal } from '../lib/todaySets'

/** Settings (spec §8, F17): account, setup, remove face, delete all data, sign out. */
export function Settings() {
  const api = useApi()
  const { service, user, setUser } = useAuth()
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState<'face' | 'all' | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  // Set after a removal so the block updates without reloading the profile.
  const [faceRemoved, setFaceRemoved] = useState(false)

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

  const removeFace = () =>
    act(async () => {
      await api.deleteFace()
      setFaceRemoved(true)
    }, 'Your face was removed. Sets will now show as unverified.')

  const deleteAll = () =>
    act(async () => {
      await api.deleteMe()
      await service.deleteAccount()
      clearLocal()
      setUser(null)
      navigate('/auth', { replace: true })
    }, 'All your data was deleted.')

  const signOut = async () => {
    if (isDemo()) return exitDemo() // signing out of the sample user just leaves demo mode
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
        Location and face setup
        <span className="block text-sm font-normal text-muted">
          Reset your gym location, or turn either opt-in on or off
        </span>
      </Link>

      <PlanCard />

      <AboutYouCard />

      <AsyncView load={api.getProfile}>
        {(profile) =>
          profile.faceEnrolled && !faceRemoved ? (
            <Danger
              title="Remove my face"
              body="Deletes your face data from Amazon Rekognition. You can enrol again later."
              confirmText="Yes, remove my face"
              open={confirm === 'face'}
              busy={busy}
              onAsk={() => setConfirm('face')}
              onCancel={() => setConfirm(null)}
              onConfirm={removeFace}
              testId="remove-face"
            />
          ) : (
            <article className="rounded-xl bg-surface p-4" data-testid="face-not-enrolled">
              <h2 className="font-semibold">No face enrolled</h2>
              <p className="mt-1 text-sm text-muted">
                ARC holds no face data for you. Your sets show as unverified.
              </p>
              <Link
                to="/setup"
                className="mt-2 inline-block min-h-11 py-2 font-semibold text-primary"
              >
                Enrol your face in Setup
              </Link>
            </article>
          )
        }
      </AsyncView>

      <Danger
        title="Delete all my data"
        body="Deletes your profile, body details and weight log, goals, workouts, check-ins, suggestions, group memberships, enrolled face and account. This can’t be undone."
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

      <button
        type="button"
        onClick={signOut}
        data-testid="sign-out"
        className="font-semibold text-primary"
      >
        Sign out
      </button>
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
