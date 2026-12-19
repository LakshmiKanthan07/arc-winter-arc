import { addDays, weekStart } from '../../shared/rules/dates'
import type { Exercise, PlanInput, PlanItem, SetInput, WorkoutSet } from '../api/types'

export const EXERCISE_TEXT: Record<Exercise, string> = {
  squat: 'Squats',
  pushup: 'Push-ups',
  curl: 'Curls',
}

/** §6.9: a plan change starts the Monday after `date` (a Monday itself → the next one). */
export const nextMonday = (date: string) => addDays(weekStart(date), 7)

/** "Mon 22 Dec" for a local YYYY-MM-DD. */
export const mondayText = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })

export const planText = (p: PlanItem) => `${EXERCISE_TEXT[p.exercise]} ${p.sets} × ${p.reps}`

/** One Log row: a recorded set (camera/timer/already saved) or an editable planned set. */
export type LogRow =
  | { kind: 'saved'; exercise: Exercise; set: WorkoutSet }
  | { kind: 'pending'; exercise: Exercise; set: SetInput }
  | { kind: 'manual'; exercise: Exercise; reps: string; id: number }

let rowId = 0
export const manualRow = (exercise: Exercise, reps: number | string): LogRow => ({
  kind: 'manual',
  exercise,
  reps: String(reps),
  id: ++rowId,
})

/**
 * §6.9 daily log rows: for each planned exercise, recorded sets fill its rows first, then the
 * rest of the planned sets are editable rows prefilled with the planned reps. Recorded sets for
 * exercises outside the plan come after.
 */
export function logRows(plan: PlanItem[], saved: WorkoutSet[], pending: SetInput[]): LogRow[] {
  const recorded: LogRow[] = [
    ...saved.map((set): LogRow => ({ kind: 'saved', exercise: set.exercise, set })),
    ...pending.map((set): LogRow => ({ kind: 'pending', exercise: set.exercise, set })),
  ]
  const rows: LogRow[] = []
  for (const p of plan) {
    const done = recorded.filter((r) => r.exercise === p.exercise)
    rows.push(...done)
    for (let i = done.length; i < p.sets; i++) rows.push(manualRow(p.exercise, p.reps))
  }
  const planned = new Set(plan.map((p) => p.exercise))
  return [...rows, ...recorded.filter((r) => !planned.has(r.exercise))]
}

/** What the plan editor holds: strings as typed. */
export interface PlanDraft {
  weeklyGoal: string
  trainingDays: number[]
  items: { exercise: Exercise; on: boolean; sets: string; reps: string }[]
}

const ALL: Exercise[] = ['squat', 'pushup', 'curl']

export function planDraft(
  p: { weeklyGoal: number; trainingDays: number[]; plan: PlanItem[] | null } | null | undefined,
  reps: (e: Exercise) => number,
): PlanDraft {
  return {
    weeklyGoal: String(p?.weeklyGoal ?? 3),
    trainingDays: p?.trainingDays ?? [1, 3, 5],
    items: ALL.map((exercise) => {
      const it = p?.plan?.find((x) => x.exercise === exercise)
      return {
        exercise,
        on: p?.plan ? !!it : exercise !== 'curl',
        sets: String(it?.sets ?? 3),
        reps: String(it?.reps ?? reps(exercise)),
      }
    }),
  }
}

const int = (s: string) => (/^\d+$/.test(s.trim()) ? Number(s) : NaN)

/** §6.9 rules: weekly ≤ training days, 1–3 exercises, sets 1–10, reps 1–100. */
export function parsePlan(
  d: PlanDraft,
): { ok: true; value: PlanInput } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {}
  if (d.trainingDays.length === 0) errors.trainingDays = 'Pick at least one training day'
  const weekly = int(d.weeklyGoal)
  if (!(weekly >= 1 && weekly <= 7)) errors.weeklyGoal = 'Sessions per week is 1–7'
  else if (weekly > d.trainingDays.length)
    errors.weeklyGoal = 'Sessions per week can’t be more than your training days'
  const on = d.items.filter((x) => x.on)
  if (on.length === 0) errors.plan = 'Pick at least one exercise'
  for (const x of on) {
    const sets = int(x.sets)
    const reps = int(x.reps)
    if (!(sets >= 1 && sets <= 10)) errors[`sets-${x.exercise}`] = 'Sets is 1–10'
    if (!(reps >= 1 && reps <= 100)) errors[`reps-${x.exercise}`] = 'Reps is 1–100'
  }
  if (Object.keys(errors).length) return { ok: false, errors }
  return {
    ok: true,
    value: {
      weeklyGoal: weekly,
      trainingDays: [...d.trainingDays].sort(),
      plan: on.map((x) => ({ exercise: x.exercise, sets: int(x.sets), reps: int(x.reps) })),
    },
  }
}
