import { useCallback, useState } from 'react'
import { suggestedTarget } from '../../shared/rules/body'
import { useApi } from '../api/context'
import type { Plan, Profile } from '../api/types'
import { mondayText, parsePlan, planDraft, planText } from '../lib/plan'
import { AsyncView } from './AsyncView'
import { PlanFields } from './PlanFields'

const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function Summary({ plan, testId }: { plan: Plan; testId: string }) {
  return (
    <div data-testid={testId} className="text-sm">
      <p>
        {plan.weeklyGoal} sessions a week on {plan.trainingDays.map((d) => DAY[d]).join(', ')}
      </p>
      <ul className="mt-1">
        {(plan.plan ?? []).map((p) => (
          <li key={p.exercise} className="font-semibold">
            {planText(p)}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Settings › Your plan (§6.9): edits start next Monday; this week keeps its plan. */
export function PlanCard() {
  const api = useApi()
  const load = useCallback(() => api.getProfile(), [api])
  return (
    <article className="rounded-xl bg-surface p-4" data-testid="plan-card">
      <h2 className="font-semibold">Your plan</h2>
      <AsyncView load={load}>{(p) => <PlanView profile={p} />}</AsyncView>
    </article>
  )
}

function PlanView({ profile }: { profile: Profile }) {
  const api = useApi()
  const [current, setCurrent] = useState(profile.currentGoal ?? null)
  const [pending, setPending] = useState(profile.pendingGoal ?? null)
  const [draft, setDraft] = useState<ReturnType<typeof planDraft> | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const level = profile.fitnessLevel ?? undefined

  async function save() {
    if (!draft) return
    const parsed = parsePlan(draft)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    setBusy(true)
    try {
      // The server decides: no plan before today → starts today; else pending until Monday.
      const goals = await api.putGoals(parsed.value)
      setCurrent(goals.currentGoal)
      setPending(goals.pendingGoal)
      setDraft(null)
      setMsg(null)
    } catch (e) {
      setErrors({ form: e instanceof Error ? e.message : 'Couldn’t save. Try again.' })
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    setBusy(true)
    try {
      await api.cancelPendingGoal()
      setPending(null)
      setMsg('Change cancelled. Your current plan carries on.')
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Couldn’t cancel. Try again.')
    } finally {
      setBusy(false)
    }
  }

  if (draft)
    return (
      <div className="mt-3 flex flex-col gap-3">
        {current && (
          <p className="text-sm text-muted">
            Changes start next Monday. This week keeps the plan it started with.
          </p>
        )}
        <PlanFields value={draft} onChange={setDraft} errors={errors} />
        {errors.form && (
          <p role="alert" className="text-secondary" data-testid="plan-form-error">
            {errors.form}
          </p>
        )}
        <button
          type="button"
          onClick={save}
          disabled={busy}
          data-testid="plan-save"
          className="min-h-11 rounded-lg bg-primary font-semibold text-canvas disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Save plan'}
        </button>
        <button
          type="button"
          onClick={() => setDraft(null)}
          className="min-h-11 font-semibold text-primary"
        >
          Cancel
        </button>
      </div>
    )

  return (
    <div className="mt-2 flex flex-col gap-3">
      {current ? (
        <Summary plan={current} testId="plan-current" />
      ) : (
        <p className="text-sm text-muted" data-testid="plan-empty">
          No plan yet. Set one to see today’s sets on the Log screen.
        </p>
      )}
      {pending && (
        <div className="rounded-lg bg-canvas p-3" data-testid="plan-pending">
          <p className="font-semibold" role="status">
            Your new plan starts {mondayText(pending.effectiveFrom)}. This week stays as it is.
          </p>
          <div className="mt-2">
            <Summary plan={pending} testId="plan-pending-summary" />
          </div>
          <button
            type="button"
            onClick={cancel}
            disabled={busy}
            data-testid="plan-cancel-pending"
            className="mt-2 min-h-11 font-semibold text-primary"
          >
            Cancel this change
          </button>
        </div>
      )}
      {msg && (
        <p role="status" className="text-sm" data-testid="plan-message">
          {msg}
        </p>
      )}
      <button
        type="button"
        data-testid="plan-edit"
        onClick={() => {
          setMsg(null)
          // Editing again starts from the pending plan, and saving replaces it.
          setDraft(planDraft(pending ?? current, (e) => suggestedTarget(e, level)))
        }}
        className="min-h-11 self-start font-semibold text-primary"
      >
        {current ? 'Edit plan' : 'Set a plan'}
      </button>
    </div>
  )
}
