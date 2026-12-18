import { useEffect, useState, type FormEvent } from 'react'
import { useApi } from '../api/context'
import type { Method, SetInput, WorkoutSet } from '../api/types'
import { SetList } from '../components/SetList'
import { combineReason, fieldErrors, localDate, logSchema, REASON_PRESETS } from '../forms/schemas'
import { markLogged, pendingSets } from '../lib/todaySets'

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

const SCALE = [1, 2, 3, 4, 5]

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
  // Sets already on today's saved session (posted straight after an earlier log), with verification.
  const [saved, setSaved] = useState<WorkoutSet[]>([])
  useEffect(() => {
    const today = localDate()
    api.getSessions().then(
      (all) => setSaved(all.find((x) => x.date === today)?.sets ?? []),
      () => {}, // optional extra; logging works without it
    )
  }, [api])

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const sleepRaw = String(fd.get('sleep') ?? '')
    const reason = String(fd.get('reason') ?? '').trim()
    const parsed = logSchema.safeParse({
      status: fd.get('status') ?? undefined,
      energy: Number(fd.get('energy')),
      motivation: Number(fd.get('motivation')),
      sleep: sleepRaw === '' ? undefined : Number(sleepRaw),
      reasonPreset: preset || undefined,
      reason: reason || undefined,
    })
    if (!parsed.success) return setErrors(fieldErrors(parsed.error))
    setErrors({})
    setState('saving')
    try {
      const { reasonPreset, reason: text, ...rest } = parsed.data
      const date = localDate()
      const log = {
        ...rest,
        reason: combineReason(reasonPreset, text),
        durationSec: sets.reduce((n, x) => n + x.durationSec + x.restSec, 0),
        method: sessionMethod(sets),
      }
      const session = await api.postSession({ ...log, date, sets })
      setSaved(session.sets)
      markLogged(date, log)
      setSets([])
      setState('saved')
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Could not save' })
      setState('idle')
    }
  }

  if (state === 'saved')
    return (
      <section className="p-4" data-testid="log-saved" role="status">
        <h1 className="font-heading text-4xl font-bold uppercase">Logged</h1>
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
          className="mt-4 font-semibold text-action"
        >
          Log another
        </button>
      </section>
    )

  const err = (k: string) =>
    errors[k] && (
      <p className="text-sm text-fire" data-testid={`log-error-${k}`}>
        {errors[k]}
      </p>
    )

  return (
    <section className="p-4">
      <h1 className="font-heading text-4xl font-bold uppercase">Log workout</h1>
      <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-4">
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
                <span className="block min-h-11 rounded-lg bg-white p-3 text-center font-semibold peer-checked:bg-action peer-checked:text-white peer-focus-visible:ring-2">
                  {s.label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {err('status')}

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            Energy (1–5)
            <select
              name="energy"
              defaultValue={3}
              data-testid="log-energy"
              className="rounded-lg border border-navy/20 bg-white p-3"
            >
              {SCALE.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            Motivation (1–5)
            <select
              name="motivation"
              defaultValue={3}
              data-testid="log-motivation"
              className="rounded-lg border border-navy/20 bg-white p-3"
            >
              {SCALE.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
        </div>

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
            className="rounded-lg border border-navy/20 bg-white p-3"
          />
        </label>
        {err('sleep')}

        <label className="flex flex-col gap-1">
          Reason (optional)
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
            data-testid="log-reason-preset"
            className="rounded-lg border border-navy/20 bg-white p-3"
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
            className="rounded-lg border border-navy/20 bg-white p-3"
          />
        </label>
        {err('reason')}

        <div data-testid="log-sets">
          <p className="font-semibold">Today’s sets</p>
          {sets.length === 0 && saved.length === 0 ? (
            <p className="text-sm text-navy/60">
              None recorded. That’s fine: you can log without sets.
            </p>
          ) : (
            <SetList saved={saved} pending={sets} />
          )}
        </div>
        {errors.form && (
          <p role="alert" data-testid="log-error" className="text-fire">
            {errors.form}
          </p>
        )}
        <button
          type="submit"
          disabled={state === 'saving'}
          data-testid="log-submit"
          className="rounded-lg bg-action p-3 font-semibold text-white disabled:opacity-60"
        >
          {state === 'saving' ? 'Saving…' : 'Save'}
        </button>
      </form>
    </section>
  )
}

function PainAdvice() {
  return (
    <p data-testid="pain-advice" className="rounded-lg bg-fire/10 p-3 text-sm">
      Please don’t train through pain. If it continues, see a qualified professional such as a
      doctor or physiotherapist.
    </p>
  )
}
