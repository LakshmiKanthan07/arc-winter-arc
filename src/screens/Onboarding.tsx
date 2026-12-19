import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { useApi } from '../api/context'
import type { ProfileInput } from '../api/types'
import { useAuth } from '../auth/auth'
import { BodyForm } from '../components/BodyForm'
import { fieldErrors, onboardingSchema } from '../forms/schemas'
import { PlanFields } from '../components/PlanFields'
import { parsePlan, planDraft } from '../lib/plan'
import { suggestedTarget } from '../../shared/rules/body'

export function Onboarding() {
  const api = useApi()
  const { user, setUser } = useAuth()
  const navigate = useNavigate()
  // Level isn't known yet, so the starting reps are the §6.8 beginner suggestion.
  const [plan, setPlan] = useState(() => planDraft(null, (e) => suggestedTarget(e)))
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  /** Set once the arc is saved: then the optional "About you" step shows. */
  const [base, setBase] = useState<ProfileInput | null>(null)

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const name = onboardingSchema.safeParse({ name: fd.get('name') })
    const parsed = parsePlan(plan)
    const errs = {
      ...(name.success ? {} : fieldErrors(name.error)),
      ...(parsed.ok ? {} : parsed.errors),
    }
    if (!name.success || !parsed.ok) return setErrors(errs)
    setErrors({})
    setBusy(true)
    try {
      const input: ProfileInput = {
        name: name.data.name,
        trainingDays: parsed.value.trainingDays,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        locationConsent: false,
        faceConsent: false,
      }
      await api.putProfile(input)
      await api.putGoals(parsed.value) // the first plan starts today (§6.9)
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
        <PlanFields value={plan} onChange={setPlan} errors={errors} />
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
