import { useState } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api/context'
import type { CheckIn as CheckInResult } from '../api/types.tmp'
import { errorText, getPosition } from '../lib/geo'

const NOT_CONFIRMED: Record<NonNullable<CheckInResult['notConfirmedReason']>, string> = {
  outside_radius: 'You look to be outside your gym’s 150 m radius.',
  low_accuracy: 'Your location was too rough (100 m or worse). Try again near a window.',
  already_checked_in_today: 'You’ve already checked in today.',
}

/** Gym check-in (F8, F9). Location is read once, on this tap. The server decides confirmed and points. */
export function CheckIn() {
  const api = useApi()
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<CheckInResult | null>(null)
  const [error, setError] = useState<{ text: string; setup?: boolean } | null>(null)

  async function checkIn() {
    setBusy(true)
    setError(null)
    try {
      setResult(await api.postCheckIn(await getPosition()))
    } catch (e) {
      const code = (e as { code?: string }).code
      setError({
        text: errorText(e, {
          consent_required: 'Turn on location check-in first.',
          gym_not_set: 'Save your gym location first.',
          profile_required: 'Finish your profile first.',
        }),
        setup: code === 'consent_required' || code === 'gym_not_set',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="font-heading text-4xl font-bold uppercase">Check in</h1>
      {!result && (
        <>
          <p className="text-navy/70">
            Tap when you’re at the gym. ARC reads your location once, just for this.
          </p>
          <button
            type="button"
            onClick={checkIn}
            disabled={busy}
            data-testid="checkin-now"
            className="rounded-xl bg-navy p-4 font-semibold text-white disabled:opacity-60"
          >
            {busy ? 'Checking…' : 'I’m at the gym'}
          </button>
        </>
      )}
      {error && (
        <div role="alert" data-testid="checkin-error" className="rounded-xl bg-white p-4">
          <p>{error.text}</p>
          {error.setup && (
            <Link to="/setup" className="mt-2 inline-block font-semibold text-action">
              Go to setup
            </Link>
          )}
          <p className="mt-2 text-sm text-navy/60">You can still log your workout by hand.</p>
        </div>
      )}
      {result && <Result r={result} />}
      <Link to="/log" className="text-center font-semibold text-action">
        Log workout
      </Link>
    </section>
  )
}

function Result({ r }: { r: CheckInResult }) {
  const w = r.weather
  return (
    <article
      data-testid="checkin-result"
      data-confirmed={r.confirmed}
      className={`rounded-xl bg-white p-4 ${r.confirmed ? '' : 'border-l-4 border-fire'}`}
    >
      <h2 className="font-heading text-2xl font-bold uppercase">
        {r.confirmed ? 'Visit confirmed' : 'Not confirmed'}
      </h2>
      {r.notConfirmedReason && <p className="mt-1">{NOT_CONFIRMED[r.notConfirmedReason]}</p>}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <dt className="text-navy/60">Distance</dt>
        <dd data-testid="checkin-distance">{Math.round(r.distanceM)} m</dd>
        <dt className="text-navy/60">Weather</dt>
        <dd data-testid="checkin-weather">
          {w.status === 'ok' && w.feelsLikeC !== null
            ? `Feels like ${Math.round(w.feelsLikeC)} °C${w.rain ? ', raining' : ''}`
            : w.status === 'unknown'
              ? 'Unknown (weather service unavailable)'
              : 'Not checked'}
        </dd>
        <dt className="text-navy/60">Determination</dt>
        <dd data-testid="checkin-points" className="font-heading text-2xl font-bold text-fire">
          +{r.points}
        </dd>
      </dl>
      {r.points > 0 && (
        <p className="mt-2 text-sm text-navy/70" data-testid="checkin-breakdown">
          Base {r.breakdown.base}
          {r.breakdown.cold > 0 && ` + cold ${r.breakdown.cold}`}
          {r.breakdown.early > 0 && ` + early ${r.breakdown.early}`}
          {r.breakdown.rain > 0 && ` + rain ${r.breakdown.rain}`}
        </p>
      )}
      {r.breakdown.cappedOut && (
        <p className="mt-2 text-sm text-navy/70">
          You’ve hit this week’s goal, so extra visits don’t add points. Rest counts too.
        </p>
      )}
    </article>
  )
}
