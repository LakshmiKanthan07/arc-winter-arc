import type { PlanDraft } from '../lib/plan'
import { EXERCISE_TEXT } from '../lib/plan'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const input = 'w-full rounded-lg border border-muted/60 bg-canvas p-3 text-base font-normal'

/** §6.9 plan editor: training days, sessions per week, 1–3 exercises with sets × reps. */
export function PlanFields({
  value: d,
  onChange,
  errors,
}: {
  value: PlanDraft
  onChange: (d: PlanDraft) => void
  errors: Record<string, string>
}) {
  const err = (k: string) =>
    errors[k] && (
      <p className="text-sm text-secondary" data-testid={`plan-error-${k}`}>
        {errors[k]}
      </p>
    )
  const toggleDay = (day: number) =>
    onChange({
      ...d,
      trainingDays: d.trainingDays.includes(day)
        ? d.trainingDays.filter((x) => x !== day)
        : [...d.trainingDays, day].sort(),
    })
  const setItem = (i: number, patch: Partial<PlanDraft['items'][number]>) =>
    onChange({ ...d, items: d.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) })

  return (
    <div className="flex flex-col gap-4" data-testid="plan-fields">
      <fieldset>
        <legend className="font-semibold">Training days</legend>
        <div className="mt-1 flex justify-between gap-1">
          {DAYS.map((label, day) => (
            <button
              key={day}
              type="button"
              aria-pressed={d.trainingDays.includes(day)}
              data-testid={`training-day-${day}`}
              onClick={() => toggleDay(day)}
              className={`min-h-11 flex-1 rounded-lg text-sm font-semibold ${d.trainingDays.includes(day) ? 'bg-primary text-canvas' : 'bg-line'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </fieldset>
      {err('trainingDays')}
      <label className="flex flex-col gap-1 font-semibold">
        Sessions per week
        <input
          inputMode="numeric"
          value={d.weeklyGoal}
          onChange={(e) => onChange({ ...d, weeklyGoal: e.target.value })}
          data-testid="weekly-goal"
          className={input}
        />
      </label>
      {err('weeklyGoal')}
      <fieldset className="flex flex-col gap-2">
        <legend className="font-semibold">Exercises each session</legend>
        {d.items.map((x, i) => (
          <div
            key={x.exercise}
            className="rounded-lg bg-surface p-3"
            data-testid={`plan-item-${x.exercise}`}
          >
            <label className="flex min-h-11 items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={x.on}
                onChange={(e) => setItem(i, { on: e.target.checked })}
                data-testid={`plan-on-${x.exercise}`}
                className="size-5 accent-primary"
              />
              {EXERCISE_TEXT[x.exercise]}
            </label>
            {x.on && (
              <div className="mt-1 flex items-end gap-2">
                <label className="flex flex-1 flex-col gap-1 text-sm">
                  Sets
                  <input
                    inputMode="numeric"
                    value={x.sets}
                    onChange={(e) => setItem(i, { sets: e.target.value })}
                    data-testid={`plan-sets-${x.exercise}`}
                    className={input}
                  />
                </label>
                <span aria-hidden className="pb-3 font-semibold">
                  ×
                </span>
                <label className="flex flex-1 flex-col gap-1 text-sm">
                  Reps per set
                  <input
                    inputMode="numeric"
                    value={x.reps}
                    onChange={(e) => setItem(i, { reps: e.target.value })}
                    data-testid={`plan-reps-${x.exercise}`}
                    className={input}
                  />
                </label>
              </div>
            )}
            {err(`sets-${x.exercise}`)}
            {err(`reps-${x.exercise}`)}
          </div>
        ))}
      </fieldset>
      {err('plan')}
    </div>
  )
}
