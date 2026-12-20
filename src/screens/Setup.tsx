import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useApi } from '../api/context'
import type { Profile } from '../api/types'
import { AsyncView } from '../components/AsyncView'
import { errorText, getPosition } from '../lib/geo'

/** Consent and setup (spec §8): the gym location, a separate, skippable opt-in (DPDP). */
export function Setup() {
  const api = useApi()
  const navigate = useNavigate()
  return (
    <section className="flex flex-col gap-4 p-4" data-testid="setup-screen">
      <h1 className="stat text-5xl">Setup</h1>
      <p className="text-muted">
        This is optional. You can record workouts without it, and skipping never costs you a streak.
      </p>
      <AsyncView load={api.getProfile}>{(p) => <SetupContent initial={p} />}</AsyncView>
      <button
        type="button"
        data-testid="setup-done"
        onClick={() => navigate('/', { replace: true })}
        className="rounded-lg bg-primary p-3 font-semibold text-canvas"
      >
        Continue
      </button>
    </section>
  )
}

function SetupContent({ initial }: { initial: Profile }) {
  const api = useApi()
  const [profile, setProfile] = useState(initial)
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [skipped, setSkipped] = useState(false)

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(label)
    setMsg(null)
    try {
      setMsg(await fn())
    } catch (e) {
      setMsg(
        errorText(e, {
          low_accuracy:
            'Location is too rough right now (100 m or worse). Step outside and try again.',
          consent_required: 'Turn on the opt-in first.',
        }),
      )
    } finally {
      setBusy(null)
    }
  }

  const setConsent = (locationConsent: boolean) =>
    run('consent', async () => {
      const { name, trainingDays, timezone } = profile
      setProfile(await api.putProfile({ name, trainingDays, timezone, locationConsent }))
      return locationConsent ? 'Opt-in saved.' : 'Opt-in withdrawn. Related data was removed.'
    })

  const saveGym = () =>
    run('gym', async () => {
      await api.putGym(await getPosition())
      setProfile((p) => ({ ...p, gymSaved: true }))
      return 'Gym saved. Check-ins within 150 m count.'
    })

  return (
    <article className="rounded-xl bg-surface p-4" data-testid="consent-location">
      <h2 className="font-heading text-2xl font-bold">Gym check-in</h2>
      <p className="mt-1 text-sm">
        ARC reads your location only when you tap Check in or start a workout. It stores the
        distance to your gym and whether you were inside, never a location history.
      </p>
      {skipped ? (
        <p className="mt-2 text-muted">Skipped. You can turn this on later in Settings.</p>
      ) : (
        <>
          <label className="mt-3 flex items-center gap-2">
            <input
              type="checkbox"
              checked={profile.locationConsent}
              disabled={busy !== null}
              onChange={(e) => setConsent(e.target.checked)}
              data-testid="consent-location-optin"
              className="size-5"
            />
            I agree to ARC using my location when I tap
          </label>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={!profile.locationConsent || busy !== null}
              onClick={saveGym}
              data-testid="gym-save"
              className="min-h-11 flex-1 rounded-lg bg-line font-semibold disabled:opacity-40"
            >
              {busy === 'gym'
                ? 'Locating…'
                : profile.gymSaved
                  ? 'Update gym location'
                  : 'I’m at my gym now'}
            </button>
            {!profile.locationConsent && (
              <button
                type="button"
                onClick={() => setSkipped(true)}
                data-testid="consent-location-skip"
                className="min-h-11 px-3 font-semibold text-primary"
              >
                Skip
              </button>
            )}
          </div>
        </>
      )}
      {msg && (
        <p role="status" className="mt-2 text-sm" data-testid="location-message">
          {msg}
        </p>
      )}
    </article>
  )
}
