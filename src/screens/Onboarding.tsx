import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useApi } from '../api/context'
import type { ProfileInput } from '../api/types'
import { useAuth } from '../auth/auth'
import { BodyForm } from '../components/BodyForm'
import { fieldErrors, onboardingSchema } from '../forms/schemas'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function Onboarding() {
  const api = useApi()
  const { user, setUser } = useAuth()
  const navigate = useNavigate()
  const [days, setDays] = useState<number[]>([1, 3, 5])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  /** Set once the arc is saved: then the optional "About you" step shows. */
  const [base, setBase] = useState<ProfileInput | null>(null)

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
      const input: ProfileInput = {
        name: v.name,
        trainingDays: v.trainingDays,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        locationConsent: false,
        faceConsent: false,
      }
      await api.putProfile(input)
      await api.putGoals({
        weeklyGoal: v.weeklyGoal,
        dailyGoal: v.dailyGoal,
        trainingDays: v.trainingDays,
      })
      if (user) setUser({ ...user, onboarded: true })
      setBase(input)
    } catch (err) {
      setErrors({ form: err instanceof Error ? err.message : 'Could not save' })
    } finally {
      setBusy(false)
    }
  }

  const err = (k: string) =>
    errors[k] && (
      <p className="text-sm text-ember" data-testid={`onboarding-error-${k}`}>
        {errors[k]}
      </p>
    )

  const toSetup = () => navigate('/setup', { replace: true })
  if (base)
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6" data-testid="about-you-step">
        <h1 className="stat text-5xl">About you</h1>
        <p>
          All optional. Your fitness level sets a starting rep target, and your weight can show a
          trend on Progress.
        </p>
        <p className="rounded-lg bg-white p-3 text-sm" data-testid="body-privacy">
          These stay private to you. They’re never shared with groups or on the leaderboard, and
          never used in your streak or score.
        </p>
        <BodyForm
          initial={{ heightCm: null, weightKg: null, birthYear: null, fitnessLevel: null }}
          submitLabel="Save and continue"
          onSave={async (body) => {
            await api.putProfile({ ...base, ...body })
            toSetup()
          }}
          extra={
            <button
              type="button"
              data-testid="about-you-skip"
              onClick={toSetup}
              className="min-h-11 font-semibold text-action"
            >
              Skip for now
            </button>
          }
        />
      </main>
    )

  return (
    <main className="mx-auto max-w-md p-6">
      <h1 className="stat text-5xl">Set your arc</h1>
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
          <p role="alert" data-testid="onboarding-error" className="text-ember">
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
