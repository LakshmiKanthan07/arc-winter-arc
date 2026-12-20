import { useEffect, useLayoutEffect, useState, type FormEvent } from 'react'
import { useApi } from '../api/context'
import type { Exercise, Method, Profile, Session, SetInput, WorkoutSet } from '../api/types'
import { SetList } from '../components/SetList'
import { combineReason, fieldErrors, localDate, logSchema, REASON_PRESETS } from '../forms/schemas'
import { markLogged, pendingSets } from '../lib/todaySets'
import { addDays } from '../../shared/rules/dates'
import { EXERCISE_TEXT, logRows, manualRow, type LogRow } from '../lib/plan'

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

/** Session method: camera if any set used it, else timer, else manual. */
const sessionMethod = (sets: SetInput[]): Method =>
  sets.some((x) => x.method === 'camera')
    ? 'camera'
    : sets.some((x) => x.method === 'timer')
      ? 'timer'
      : 'manual'

export function LogWorkout() {
  const api = useApi()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [preset, setPreset] = useState('')
  const [sets, setSets] = useState(() => pendingSets(localDate()))
  // The server accepts today or yesterday (device time zone). Queued Live-set sets belong to today.
  const [day, setDay] = useState<'today' | 'yesterday'>('today')
  const today = localDate()
  const date = day === 'today' ? today : addDays(today, -1)
  const daySets = day === 'today' ? sets : []
  // Saved sessions, to show sets already on the chosen day and warn that it is already logged.
  const [sessions, setSessions] = useState<Session[] | null>(null) // null = still loading
  useEffect(() => {
    // Optional; logging works without it. A session saved meanwhile stays first, so it wins `find`.
    const add = (all: Session[]) => setSessions((cur) => [...(cur ?? []), ...all])
    api.getSessions().then(add, () => add([]))
  }, [api])
  const existing = sessions?.find((x) => x.date === date)
  // Sets on the session just saved, with verification, for the "Logged" screen.
  const [saved, setSaved] = useState<WorkoutSet[]>([])
  // §6.9: today's plan → one row per planned set. Logging works without it.
  const [profile, setProfile] = useState<Profile | null | 'error'>(null)
  const loadPlan = () => {
    setProfile(null)
    api.getProfile().then(setProfile, () => setProfile('error'))
  }
  useEffect(loadPlan, [api]) // eslint-disable-line react-hooks/exhaustive-deps
  // shortcut: yesterday also uses the plan in effect today; they differ only on a Monday
  // right after a plan change. Read the goal history if that matters.
  const plan = profile && profile !== 'error' ? (profile.currentGoal?.plan ?? []) : []
  const [rows, setRows] = useState<LogRow[]>([])
  // Build rows once both the plan and the saved sets are in, so a late load never wipes edits.
  // Layout effect: rows must be in place before a tap on Save, or queued sets would be dropped.
  const ready = profile !== null && sessions !== null
  useLayoutEffect(
    () => {
      if (ready) setRows(logRows(plan, existing?.sets ?? [], daySets))
    },
    // Rebuild when the day, plan or recorded sets change; edits in between are the user's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ready, day, profile, existing, sets],
  )

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const sleepRaw = String(fd.get('sleep') ?? '')
    const reason = String(fd.get('reason') ?? '').trim()
    const parsed = logSchema.safeParse({
      status: fd.get('status') ?? undefined,
      sleep: sleepRaw === '' ? undefined : Number(sleepRaw),
      reasonPreset: preset || undefined,
      reason: reason || undefined,
    })
    const rowErrors: Record<string, string> = {}
    // Saved before the plan/sets loaded: still send the queued Live-set sets, never drop them.
    const current = ready ? rows : logRows([], [], daySets)
    for (const r of current)
      if (
        (r.kind === 'manual' && !/^\d+$/.test(r.reps.trim())) ||
        (r.kind === 'manual' && Number(r.reps) > 500)
      )
        rowErrors[`row-${r.id}`] = 'Reps is 0–500'
    if (!parsed.success || Object.keys(rowErrors).length)
      return setErrors({ ...(parsed.success ? {} : fieldErrors(parsed.error)), ...rowErrors })
    setErrors({})
    // Skipped saves no sets (§6.9). Otherwise: recorded Live-set sets + the planned rows done.
    const done: SetInput[] =
      parsed.data.status === 'skipped'
        ? []
        : current.flatMap((r): SetInput[] =>
            r.kind === 'pending'
              ? [r.set]
              : r.kind === 'manual' && Number(r.reps) > 0
                ? [
                    {
                      exercise: r.exercise,
                      reps: Number(r.reps),
                      durationSec: 0,
                      restSec: 0,
                      corrected: false,
                      method: 'manual',
                    },
                  ]
                : [],
          )
    setState('saving')
    try {
      const { reasonPreset, reason: text, ...rest } = parsed.data
      const log = {
        ...rest,
        reason: combineReason(reasonPreset, text),
        durationSec: done.reduce((n, x) => n + x.durationSec + x.restSec, 0),
        method: sessionMethod(done),
      }
      const session = await api.postSession({ ...log, date, sets: done })
      setSaved(session.sets)
      setSessions((all) => [session, ...(all ?? []).filter((x) => x.date !== date)])
      markLogged(date, log)
      if (day === 'today') setSets([])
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

        <PlannedSets
          day={day}
          profile={ready ? profile : null}
          rows={rows}
          setRows={setRows}
          errors={errors}
          onRetry={loadPlan}
        />
        {errors.form && (
          <p role="alert" data-testid="log-error" className="text-secondary">
            {errors.form}
          </p>
        )}
        <button
          type="submit"
          disabled={state === 'saving'}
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

/** §6.9 rows: planned sets prefilled with planned reps; Live-set sets fill their rows. */
function PlannedSets({
  day,
  profile,
  rows,
  setRows,
  errors,
  onRetry,
}: {
  day: 'today' | 'yesterday'
  profile: Profile | null | 'error'
  rows: LogRow[]
  setRows: (f: (rows: LogRow[]) => LogRow[]) => void
  errors: Record<string, string>
  onRetry: () => void
}) {
  const plan = profile && profile !== 'error' ? (profile.currentGoal?.plan ?? []) : []
  const groups: Exercise[] = [
    ...new Set<Exercise>([
      ...plan.map((p) => p.exercise),
      ...rows.map((r) => r.exercise),
      ...(plan.length === 0 ? (['squat', 'pushup', 'curl'] as const) : []),
    ]),
  ]
  const reps = (e: Exercise) => plan.find((p) => p.exercise === e)?.reps ?? 10
  const add = (e: Exercise) =>
    setRows((rs) => {
      const last = rs.map((r) => r.exercise).lastIndexOf(e)
      const row = manualRow(e, reps(e))
      return last < 0 ? [...rs, row] : [...rs.slice(0, last + 1), row, ...rs.slice(last + 1)]
    })

  return (
    <div data-testid="log-sets" className="flex flex-col gap-3">
      <p className="font-semibold">{day === 'today' ? 'Today’s sets' : 'Yesterday’s sets'}</p>
      {profile === null && (
        <p className="text-sm text-muted" data-testid="plan-loading">
          Loading your plan…
        </p>
      )}
      {profile === 'error' && (
        <p className="text-sm" role="alert" data-testid="plan-load-error">
          Couldn’t load your plan. You can still add sets below.{' '}
          {/* A retry rebuilds the rows, so it is offered only while there are none to lose. */}
          {!rows.some((r) => r.kind === 'manual') && (
            <button type="button" onClick={onRetry} className="font-semibold text-primary">
              Try again
            </button>
          )}
        </p>
      )}
      {profile && profile !== 'error' && plan.length === 0 && (
        <p className="text-sm text-muted" data-testid="plan-none">
          No plan yet: add any sets you did, or set a plan in Settings.
        </p>
      )}
      {profile !== null &&
        groups.map((e) => {
          const mine = rows.filter((r) => r.exercise === e)
          const saved = mine.flatMap((r) => (r.kind === 'saved' ? [r.set] : []))
          const pending = mine.flatMap((r) => (r.kind === 'pending' ? [r.set] : []))
          const manual = mine.filter((r) => r.kind === 'manual')
          const offset = saved.length + pending.length
          return (
            <div key={e} className="rounded-lg bg-surface p-3" data-testid={`log-group-${e}`}>
              <p className="font-semibold">{EXERCISE_TEXT[e]}</p>
              {offset > 0 && (
                <div className="mt-1">
                  <SetList saved={saved} pending={pending} />
                </div>
              )}
              <ol className="mt-1 flex flex-col gap-1">
                {manual.map((r, j) => {
                  const i = offset + j
                  return (
                    <li
                      key={r.kind === 'manual' ? r.id : i}
                      className="flex min-h-11 items-center gap-2 text-sm"
                      data-testid={`log-row-${e}`}
                      data-kind={r.kind}
                    >
                      <span className="w-12 text-muted">Set {i + 1}</span>
                      {r.kind === 'manual' ? (
                        <>
                          <label className="flex flex-1 items-center gap-2">
                            <input
                              inputMode="numeric"
                              aria-label={`${EXERCISE_TEXT[e]} set ${i + 1} reps`}
                              value={r.reps}
                              onChange={(ev) =>
                                setRows((rs) =>
                                  rs.map((x) =>
                                    x.kind === 'manual' && x.id === r.id
                                      ? { ...x, reps: ev.target.value }
                                      : x,
                                  ),
                                )
                              }
                              data-testid={`log-reps-${e}-${i}`}
                              className="w-20 rounded-lg border border-muted/60 bg-canvas p-2 text-right text-base"
                            />
                            reps
                          </label>
                          <button
                            type="button"
                            aria-label={`Remove ${EXERCISE_TEXT[e]} set ${i + 1}`}
                            onClick={() =>
                              setRows((rs) =>
                                rs.filter((x) => !(x.kind === 'manual' && x.id === r.id)),
                              )
                            }
                            data-testid={`log-remove-${e}-${i}`}
                            className="min-h-11 min-w-11 font-semibold text-primary"
                          >
                            Remove
                          </button>
                        </>
                      ) : null}
                      {r.kind === 'manual' && errors[`row-${r.id}`] && (
                        <span className="text-secondary">{errors[`row-${r.id}`]}</span>
                      )}
                    </li>
                  )
                })}
              </ol>
              <button
                type="button"
                onClick={() => add(e)}
                data-testid={`log-add-${e}`}
                className="mt-1 min-h-11 font-semibold text-primary"
              >
                Add a set
              </button>
            </div>
          )
        })}
    </div>
  )
}
