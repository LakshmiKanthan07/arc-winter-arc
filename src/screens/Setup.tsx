import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useApi } from '../api/context'
import type { Profile } from '../api/types'
import { AsyncView } from '../components/AsyncView'
import { Liveness } from '../face/Liveness'
import { errorText, getPosition } from '../lib/geo'

/** Consent and setup (spec §8): location and face, each a separate, skippable opt-in (DPDP). */
export function Setup() {
  const api = useApi()
  const navigate = useNavigate()
  return (
    <section className="flex flex-col gap-4 p-4" data-testid="setup-screen">
      <h1 className="font-heading text-4xl font-bold uppercase">Setup</h1>
      <p className="text-navy/70">
        Both are optional. Manual logging always works, and skipping never costs you a streak.
      </p>
      <AsyncView load={api.getProfile}>{(p) => <SetupContent initial={p} />}</AsyncView>
      <button
        type="button"
        data-testid="setup-done"
        onClick={() => navigate('/', { replace: true })}
        className="rounded-lg bg-action p-3 font-semibold text-white"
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
  const [msg, setMsg] = useState<{ location?: string; face?: string }>({})
  const [skipped, setSkipped] = useState({ location: false, face: false })
  const [capturing, setCapturing] = useState(false)

  async function run(key: 'location' | 'face', label: string, fn: () => Promise<string>) {
    setBusy(label)
    setMsg((m) => ({ ...m, [key]: undefined }))
    try {
      const text = await fn()
      setMsg((m) => ({ ...m, [key]: text }))
    } catch (e) {
      setMsg((m) => ({
        ...m,
        [key]: errorText(e, {
          low_accuracy:
            'Location is too rough right now (100 m or worse). Step outside and try again.',
          consent_required: 'Turn on the opt-in first.',
        }),
      }))
    } finally {
      setBusy(null)
    }
  }

  const setConsent = (key: 'locationConsent' | 'faceConsent', value: boolean) =>
    run(key === 'locationConsent' ? 'location' : 'face', key, async () => {
      const { name, trainingDays, timezone, locationConsent, faceConsent } = profile
      const next = await api.putProfile({
        name,
        trainingDays,
        timezone,
        locationConsent,
        faceConsent,
        [key]: value,
      })
      setProfile(next)
      return value ? 'Opt-in saved.' : 'Opt-in withdrawn. Related data was removed.'
    })

  const saveGym = () =>
    run('location', 'gym', async () => {
      await api.putGym(await getPosition())
      setProfile((p) => ({ ...p, gymSaved: true }))
      return 'Gym saved. Check-ins within 150 m count.'
    })

  const enrolFace = (sessionId: string) => {
    setCapturing(false)
    return run('face', 'enrol', async () => {
      await api.enrollFace(sessionId)
      setProfile((p) => ({ ...p, faceEnrolled: true }))
      return 'Face enrolled.'
    })
  }

  return (
    <>
      <article className="rounded-xl bg-white p-4" data-testid="consent-location">
        <h2 className="font-heading text-2xl font-bold uppercase">Gym check-in</h2>
        <p className="mt-1 text-sm">
          ARC reads your location only when you tap Check in. It stores the distance to your gym and
          whether you were inside, never a location history.
        </p>
        {skipped.location ? (
          <p className="mt-2 text-navy/60">Skipped. You can turn this on later in Settings.</p>
        ) : (
          <>
            <label className="mt-3 flex items-center gap-2">
              <input
                type="checkbox"
                checked={profile.locationConsent}
                disabled={busy !== null}
                onChange={(e) => setConsent('locationConsent', e.target.checked)}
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
                className="min-h-11 flex-1 rounded-lg bg-navy font-semibold text-white disabled:opacity-40"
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
                  onClick={() => setSkipped((s) => ({ ...s, location: true }))}
                  data-testid="consent-location-skip"
                  className="min-h-11 px-3 font-semibold text-action"
                >
                  Skip
                </button>
              )}
            </div>
          </>
        )}
        {msg.location && (
          <p role="status" className="mt-2 text-sm" data-testid="location-message">
            {msg.location}
          </p>
        )}
      </article>

      <article className="rounded-xl bg-white p-4" data-testid="consent-face">
        <h2 className="font-heading text-2xl font-bold uppercase">Face check</h2>
        <p className="mt-1 text-sm">
          So only your own reps count on the leaderboard. A short liveness capture goes to Amazon
          Rekognition, which keeps a face feature vector, never your photo. You can remove it any
          time.
        </p>
        {skipped.face ? (
          <p className="mt-2 text-navy/60">Skipped. Your sets will show as unverified.</p>
        ) : (
          <>
            <label className="mt-3 flex items-center gap-2">
              <input
                type="checkbox"
                checked={profile.faceConsent}
                disabled={busy !== null}
                onChange={(e) => setConsent('faceConsent', e.target.checked)}
                data-testid="consent-face-optin"
                className="size-5"
              />
              I agree to face verification (biometric data)
            </label>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={!profile.faceConsent || busy !== null || capturing}
                onClick={() => {
                  setMsg((m) => ({ ...m, face: undefined }))
                  setCapturing(true)
                }}
                data-testid="face-enrol"
                className="min-h-11 flex-1 rounded-lg bg-navy font-semibold text-white disabled:opacity-40"
              >
                {busy === 'enrol'
                  ? 'Checking…'
                  : profile.faceEnrolled
                    ? 'Re-enrol face'
                    : 'Enrol my face'}
              </button>
              {!profile.faceConsent && (
                <button
                  type="button"
                  onClick={() => setSkipped((s) => ({ ...s, face: true }))}
                  data-testid="consent-face-skip"
                  className="min-h-11 px-3 font-semibold text-action"
                >
                  Skip
                </button>
              )}
            </div>
          </>
        )}
        {capturing && (
          <div className="mt-3">
            <Liveness onDone={enrolFace} onCancel={() => setCapturing(false)} />
          </div>
        )}
        {msg.face && (
          <p role="status" className="mt-2 text-sm" data-testid="face-message">
            {msg.face}
          </p>
        )}
      </article>
    </>
  )
}
