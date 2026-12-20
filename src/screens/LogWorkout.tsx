import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api/context'
import type { Profile, Session, SessionStatus, SetInput, WorkoutSet } from '../api/types'
import { SetList } from '../components/SetList'
import { combineReason, fieldErrors, localDate, logSchema, REASON_PRESETS } from '../forms/schemas'
import { markLogged, pendingSets } from '../lib/todaySets'
import { addDays } from '../../shared/rules/dates'
import { EXERCISE_TEXT, planProgress } from '../lib/plan'

const STATUSES = [
  { value: 'done', label: 'Done' },
  { value: 'shorter', label: 'Shorter' },
  { value: 'skipped', label: 'Skipped' },
] as const

const PRESET_LABEL: Record<(typeof REASON_PRESETS)[number], string> = {
  no_time: 'No time',
  tired: 'Tired',
  sick: 'Sick',
  pain_injury: 'Pain or injury',
  other: 'Other',
}

export function LogWorkout() {
  const api = useApi()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [preset, setPreset] = useState('')
  const [status, setStatus] = useState<SessionStatus | null>(null)
  // The server accepts today or yesterday (device time zone).
  const [day, setDay] = useState<'today' | 'yesterday'>('today')
  const today = localDate()
  const date = day === 'today' ? today : addDays(today, -1)
  // Read on every render: the queue on the phone is the only copy, so nothing here can go stale.
  const queued = pendingSets(date)
  // Saved sessions, to show sets already on the chosen day and warn that it is already logged.
  const [sessions, setSessions] = useState<Session[] | null>(null) // null = still loading
  const [sessionsFailed, setSessionsFailed] = useState(false)
  useEffect(() => {
    // Logging works without it. A session saved meanwhile stays first, so it wins `find`.
    const add = (all: Session[]) => setSessions((cur) => [...(cur ?? []), ...all])
    api.getSessions().then(add, () => {
      setSessionsFailed(true)
      add([])
    })
  }, [api])
  const existing = sessions?.find((x) => x.date === date)
  // A queued set already on the saved session: it was stored but the reply was lost. It is still
  // sent, so the queue clears (the server skips it), but shown and counted once.
  const isNew = (x: SetInput) => !existing?.sets.some((s) => s.setId === x.setId)
  const unsaved = queued.filter(isNew)
  // Sets on the session just saved, with verification, for the "Logged" screen.
  const [saved, setSaved] = useState<WorkoutSet[]>([])
  // §6.9: today's plan, shown as progress. Logging works without it.
  const [profile, setProfile] = useState<Profile | null | 'error'>(null)
  const loadPlan = () => {
    api.getProfile().then(setProfile, () => setProfile('error'))
  }
  useEffect(loadPlan, [api]) // eslint-disable-line react-hooks/exhaustive-deps
  // shortcut: yesterday also uses the plan in effect today; they differ only on a Monday
  // right after a plan change. Read the goal history if that matters.

  // Done and Shorter need a camera set that day (the server checks too: camera_set_required).
  // If the saved sessions can't load, only the server can tell, so Save stays on.
  const hasCameraSet =
    queued.length > 0 || !!existing?.sets.some((x) => x.method === 'camera') || sessionsFailed
  const needsSet = (status === 'done' || status === 'shorter') && !hasCameraSet

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (needsSet) return
    const fd = new FormData(e.currentTarget)
    const sleepRaw = String(fd.get('sleep') ?? '')
    const reason = String(fd.get('reason') ?? '').trim()
    const parsed = logSchema.safeParse({
      status: status ?? undefined,
      sleep: sleepRaw === '' ? undefined : Number(sleepRaw),
      reasonPreset: preset || undefined,
      reason: reason || undefined,
    })
    if (!parsed.success) return setErrors(fieldErrors(parsed.error))
    setErrors({})
    // Skipped sends no sets; any recorded ones stay queued on the phone.
    const skipped = parsed.data.status === 'skipped'
    const sets: SetInput[] = skipped ? [] : pendingSets(date)
    // A re-post replaces the day's fields, so its time covers the sets already saved too.
    const all = skipped ? [] : [...(existing?.sets ?? []), ...sets.filter(isNew)]
    setState('saving')
    try {
      const { reasonPreset, reason: text, ...rest } = parsed.data
      const log = {
        ...rest,
        reason: combineReason(reasonPreset, text),
        durationSec: all.reduce((n, x) => n + x.durationSec + x.restSec, 0),
        method: skipped ? ('manual' as const) : ('camera' as const),
      }
      const session = await api.postSession({ ...log, date, sets })
      setSaved(session.sets)
      setSessions((all) => [session, ...(all ?? []).filter((x) => x.date !== date)])
      markLogged(date, log, sets.length)
      setStatus(null)
      setState('saved')
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Could not save' })
      setState('idle')
    }
  }

  if (state === 'saved')
    return (
      <section className="p-4" data-testid="log-saved" role="status">
        <h1 className="stat text-5xl">Logged</h1>
        <p className="mt-2">Saved. Showing up and logging it is what keeps the arc going.</p>
        {saved.length > 0 && (
          <div className="mt-3">
            <SetList saved={saved} />
          </div>
        )}
        {preset === 'pain_injury' && <PainAdvice />}
        <button
          type="button"
          onClick={() => setState('idle')}
          className="mt-4 font-semibold text-primary"
        >
          Log another
        </button>
      </section>
    )

  const err = (k: string) =>
    errors[k] && (
      <p className="text-sm text-secondary" data-testid={`log-error-${k}`}>
        {errors[k]}
      </p>
    )

  return (
    <section className="p-4">
      <h1 className="stat text-5xl">Log workout</h1>
      <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-4">
        <fieldset>
          <legend className="font-semibold">Which day?</legend>
          <div className="mt-1 grid grid-cols-2 gap-2">
            {(['today', 'yesterday'] as const).map((d) => (
              <label key={d} className="cursor-pointer">
                <input
                  type="radio"
                  name="day"
                  value={d}
                  checked={day === d}
                  onChange={() => setDay(d)}
                  className="peer sr-only"
                  data-testid={`log-day-${d}`}
                />
                <span className="block min-h-11 rounded-lg bg-surface p-3 text-center font-semibold peer-checked:bg-primary peer-checked:text-canvas peer-focus-visible:ring-2">
                  {d === 'today' ? 'Today' : 'Yesterday'}
                </span>
              </label>
            ))}
          </div>
          {existing && (
            <p data-testid="log-already" className="mt-2 text-sm text-muted">
              You’ve already logged {day}. Saving again updates that log; nothing is lost.
            </p>
          )}
        </fieldset>
        <fieldset>
          <legend className="font-semibold">How did it go?</legend>
          <div className="mt-1 grid grid-cols-3 gap-2">
            {STATUSES.map((s) => (
              <label key={s.value} className="cursor-pointer">
                <input
                  type="radio"
                  name="status"
                  value={s.value}
                  checked={status === s.value}
                  onChange={() => setStatus(s.value)}
                  className="peer sr-only"
                  data-testid={`log-status-${s.value}`}
                />
                <span className="block min-h-11 rounded-lg bg-surface p-3 text-center font-semibold peer-checked:bg-primary peer-checked:text-canvas peer-focus-visible:ring-2">
                  {s.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {err('status')}

        <label className="flex flex-col gap-1">
          Sleep last night (hours)
          <input
            name="sleep"
            type="number"
            inputMode="decimal"
            step={0.5}
            min={0}
            max={14}
            defaultValue={7}
            data-testid="log-sleep"
            className="rounded-lg border border-muted/60 bg-canvas p-3"
          />
        </label>
        {err('sleep')}

        <label className="flex flex-col gap-1">
          Reason (optional)
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            data-testid="log-reason-preset"
            className="rounded-lg border border-muted/60 bg-canvas p-3"
          >
            <option value="">None</option>
            {REASON_PRESETS.map((p) => (
              <option key={p} value={p}>
                {PRESET_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        {preset === 'pain_injury' && <PainAdvice />}
        <label className="flex flex-col gap-1">
          Anything else? (optional)
          <textarea
            name="reason"
            maxLength={200}
            rows={2}
            data-testid="log-reason"
            className="rounded-lg border border-muted/60 bg-canvas p-3"
          />
        </label>
        {err('reason')}

        <RecordedSets
          day={day}
          profile={profile}
          loading={sessions === null}
          saved={existing?.sets ?? []}
          queued={unsaved}
          onRetry={() => {
            setProfile(null)
            loadPlan()
          }}
        />
        {status === 'skipped' && unsaved.length > 0 && (
          <p className="text-sm text-muted" data-testid="log-skip-keeps">
            Skipped saves no sets. The ones you recorded stay on this phone; pick Done or Shorter to
            log them.
          </p>
        )}
        {needsSet && (
          <p
            id="log-needs-set"
            role="status"
            data-testid="log-needs-set"
            className="rounded-lg bg-surface p-3 text-sm"
          >
            {sessions === null ? (
              'Checking for sets you already saved…'
            ) : day === 'today' ? (
              <>
                Done and Shorter need at least one set counted by the camera today.{' '}
                <Link to="/live" className="font-semibold text-primary">
                  Record a set
                </Link>
                , or pick Skipped.
              </>
            ) : (
              <>
                No set was recorded yesterday, so it can only be logged as Skipped. You can still{' '}
                <Link to="/live" className="font-semibold text-primary">
                  record a set for today
                </Link>
                .
              </>
            )}
          </p>
        )}
        {errors.form && (
          <p role="alert" data-testid="log-error" className="text-secondary">
            {errors.form}
          </p>
        )}
        <button
          type="submit"
          disabled={state === 'saving' || needsSet}
          aria-describedby={needsSet ? 'log-needs-set' : undefined}
          data-testid="log-submit"
          className="rounded-lg bg-primary p-3 font-semibold text-canvas disabled:opacity-60"
        >
          {state === 'saving' ? 'Saving…' : 'Save'}
        </button>
      </form>
    </section>
  )
}

function PainAdvice() {
  return (
    <p data-testid="pain-advice" className="rounded-lg bg-secondary/10 p-3 text-sm">
      Please don’t train through pain. If it continues, see a qualified professional such as a
      doctor or physiotherapist.
    </p>
  )
}

/** §6.9: the plan as progress, from sets the camera counted. Nothing here can be typed in. */
function RecordedSets({
  day,
  profile,
  loading,
  saved,
  queued,
  onRetry,
}: {
  day: 'today' | 'yesterday'
  profile: Profile | null | 'error'
  loading: boolean
  saved: WorkoutSet[]
  queued: SetInput[]
  onRetry: () => void
}) {
  const plan = profile && profile !== 'error' ? (profile.currentGoal?.plan ?? []) : []
  const progress = planProgress(plan, [...saved, ...queued])
  return (
    <div data-testid="log-sets" className="flex flex-col gap-3">
      <p className="font-semibold">{day === 'today' ? 'Today’s sets' : 'Yesterday’s sets'}</p>
      {(profile === null || loading) && (
        <p className="text-sm text-muted" data-testid="plan-loading" role="status">
          Loading your plan and sets…
        </p>
      )}
      {profile === 'error' && (
        <p className="text-sm" role="alert" data-testid="plan-load-error">
          Couldn’t load your plan. You can still save this log.{' '}
          <button type="button" onClick={onRetry} className="font-semibold text-primary">
            Try again
          </button>
        </p>
      )}
      {profile && profile !== 'error' && plan.length === 0 && (
        <p className="text-sm text-muted" data-testid="plan-none">
          No plan yet. You can set one in Settings.
        </p>
      )}
      {progress.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-lg bg-surface px-3">
          {progress.map((p) => (
            <li
              key={p.exercise}
              className="py-3"
              data-testid={`log-progress-${p.exercise}`}
              data-recorded={p.recorded}
            >
              <span className="font-semibold">{EXERCISE_TEXT[p.exercise]}:</span>{' '}
              {p.planned > 0
                ? `${p.recorded} of ${p.planned} sets recorded`
                : `${p.recorded} ${p.recorded === 1 ? 'set' : 'sets'} recorded`}
            </li>
          ))}
        </ul>
      )}
      {saved.length + queued.length > 0 && <SetList saved={saved} pending={queued} />}
      {day === 'today' && (
        <Link
          to="/live"
          data-testid="log-record"
          className="min-h-11 rounded-lg border border-primary p-3 text-center font-semibold text-primary"
        >
          Record a set with the camera
        </Link>
      )}
    </div>
  )
}
