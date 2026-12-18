import { useState } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api/context'
import type { CheckIn as CheckInResult } from '../api/types'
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
  const b = r.breakdown
  const feels = w.status === 'ok' && w.feelsLikeC !== null ? Math.round(w.feelsLikeC) : null
  const rows = [
    { label: 'Gym visit', pts: b.base },
    { label: feels !== null ? `Cold: feels like ${feels} °C` : 'Cold', pts: b.cold },
    { label: 'Early: before 8 am', pts: b.early },
    { label: 'Rain', pts: b.rain },
  ].filter((row) => row.pts > 0)
  const earned = r.confirmed && r.points > 0

  return (
    <article
      data-testid="checkin-result"
      data-confirmed={r.confirmed}
      className={`overflow-hidden rounded-xl bg-white ${r.confirmed ? '' : 'border-l-4 border-fire'}`}
    >
      {earned && (
        <div className="bg-gradient-to-br from-navy to-action p-5 text-center text-white">
          <p className="font-semibold uppercase tracking-wide text-white/80">Visit confirmed</p>
          <p
            data-testid="checkin-points"
            className="font-heading text-7xl font-bold text-orange-300 motion-safe:animate-rise"
          >
            +{r.points}
          </p>
          <p className="font-semibold">Determination points</p>
          {b.cold > 0 && feels !== null && (
            <p className="mt-2 text-sm text-white/90" data-testid="checkin-cheer">
              You showed up at {feels} °C. That’s what a Winter Arc is about.
            </p>
          )}
        </div>
      )}
      <div className="p-4">
        {!earned && (
          <>
            <h2 className="font-heading text-2xl font-bold uppercase">
              {r.confirmed ? 'Visit confirmed' : 'Not confirmed'}
            </h2>
            {r.notConfirmedReason && <p className="mt-1">{NOT_CONFIRMED[r.notConfirmedReason]}</p>}
          </>
        )}
        {earned && (
          <dl data-testid="checkin-breakdown" className="text-sm">
            {rows.map((row, i) => (
              <div
                key={row.label}
                className="flex justify-between border-b border-navy/10 py-2 motion-safe:animate-rise"
                style={{ animationDelay: `${150 + i * 120}ms` }}
              >
                <dt>{row.label}</dt>
                <dd className="font-semibold">+{row.pts}</dd>
              </div>
            ))}
            <div className="flex justify-between py-2 font-heading text-xl font-bold">
              <dt>Total</dt>
              <dd className="text-fire">+{r.points}</dd>
            </div>
          </dl>
        )}
        <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <dt className="text-navy/60">Distance</dt>
          <dd data-testid="checkin-distance">{Math.round(r.distanceM)} m</dd>
          <dt className="text-navy/60">Weather</dt>
          <dd data-testid="checkin-weather">
            {feels !== null
              ? `Feels like ${feels} °C${w.rain ? ', raining' : ''}`
              : w.status === 'unknown'
                ? 'Unknown (weather service unavailable)'
                : 'Not checked'}
          </dd>
          {!earned && (
            <>
              <dt className="text-navy/60">Determination</dt>
              <dd data-testid="checkin-points" className="font-heading text-2xl font-bold">
                +{r.points}
              </dd>
            </>
          )}
        </dl>
        {b.cappedOut && (
          <p className="mt-2 text-sm text-navy/70">
            You’ve hit this week’s goal, so extra visits don’t add points. Rest counts too.
          </p>
        )}
        <p className="mt-2 text-xs text-navy/50">
          Points follow fixed rules (base, cold, early, rain), capped at your weekly goal.
        </p>
      </div>
    </article>
  )
}
