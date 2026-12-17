import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useApi } from '../api/context'
import { useAuth } from '../auth/auth'
import { fieldErrors, onboardingSchema } from '../forms/schemas'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function Onboarding() {
  const api = useApi()
  const { user, setUser } = useAuth()
  const navigate = useNavigate()
  const [days, setDays] = useState<number[]>([1, 3, 5])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const toggle = (d: number) =>
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()))

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const parsed = onboardingSchema.safeParse({
      name: fd.get('name'),
      trainingDays: days,
      weeklyGoal: Number(fd.get('weeklyGoal')),
      dailyGoal: Number(fd.get('dailyGoal')),
    })
    if (!parsed.success) return setErrors(fieldErrors(parsed.error))
    setErrors({})
    setBusy(true)
    try {
      const v = parsed.data
      await api.putProfile({
        name: v.name,
        trainingDays: v.trainingDays,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        locationConsent: false,
        faceConsent: false,
      })
      await api.putGoals({
        weeklyGoal: v.weeklyGoal,
        dailyGoal: v.dailyGoal,
        trainingDays: v.trainingDays,
      })
      if (user) setUser({ ...user, onboarded: true })
      navigate('/setup', { replace: true })
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Could not save' })
    } finally {
      setBusy(false)
    }
  }

  const err = (k: string) =>
    errors[k] && (
      <p className="text-sm text-fire" data-testid={`onboarding-error-${k}`}>
        {errors[k]}
      </p>
    )

  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="font-heading text-4xl font-bold uppercase">Set your arc</h1>
      <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-4">
        <label className="flex flex-col gap-1">
          Name
          <input
            name="name"
            data-testid="onboarding-name"
            className="rounded-lg border border-navy/20 bg-white p-3"
          />
        </label>
        {err('name')}
        <fieldset>
          <legend>Training days</legend>
          <div className="mt-1 flex justify-between gap-1">
            {DAYS.map((label, d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days.includes(d)}
                data-testid={`training-day-${d}`}
                onClick={() => toggle(d)}
                className={`min-h-11 flex-1 rounded-lg text-sm font-semibold ${days.includes(d) ? 'bg-action text-white' : 'bg-white'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        {err('trainingDays')}
        <label className="flex flex-col gap-1">
          Sessions per week
          <input
            name="weeklyGoal"
            type="number"
            inputMode="numeric"
            min={1}
            max={7}
            defaultValue={3}
            data-testid="weekly-goal"
            className="rounded-lg border border-navy/20 bg-white p-3"
          />
        </label>
        {err('weeklyGoal')}
        <label className="flex flex-col gap-1">
          Sets per day
          <input
            name="dailyGoal"
            type="number"
            inputMode="numeric"
            min={1}
            max={30}
            defaultValue={6}
            data-testid="daily-goal"
            className="rounded-lg border border-navy/20 bg-white p-3"
          />
        </label>
        {err('dailyGoal')}
        {errors.form && (
          <p role="alert" data-testid="onboarding-error" className="text-fire">
            {errors.form}
          </p>
        )}
        {Object.keys(errors).length > 0 && !errors.form && (
          <p role="alert" data-testid="onboarding-error" className="sr-only">
            Please fix the highlighted fields
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          data-testid="onboarding-submit"
          className="rounded-lg bg-action p-3 font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Start my arc'}
        </button>
      </form>
    </main>
  )
}
