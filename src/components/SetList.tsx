import type { SetInput, UnverifiedReason, WorkoutSet } from '../api/types'

const EXERCISE_LABEL = { squat: 'Squats', pushup: 'Push-ups', curl: 'Curls' } as const

const REASON: Record<UnverifiedReason, string> = {
  tracking_lost: 'tracking was lost',
  second_person: 'someone else was in view',
  face_mismatch: 'the face didn’t match',
  liveness_failed: 'the face check failed',
  no_face_enrolled: 'no face enrolled',
  check_error: 'the face check couldn’t run',
  no_consent: 'face checks are off',
  check_reused: 'the face check was used for another set',
}

/**
 * Today's sets with their verification (spec §6.6, §14 step 5). `verified` comes from the server;
 * queued sets are shown as not sent yet. Unverified sets still count in the log.
 */
export function SetList({ saved, pending = [] }: { saved: WorkoutSet[]; pending?: SetInput[] }) {
  return (
    <ul className="flex flex-col gap-1 text-sm" data-testid="set-list">
      {saved.map((x) => (
        <li
          key={x.setId}
          data-testid="set-row"
          data-verified={x.verified}
          className="flex items-center justify-between gap-2 rounded-lg bg-surface p-2"
        >
          <span>
            {EXERCISE_LABEL[x.exercise]}: {x.reps} reps
            {x.corrected ? ' (corrected)' : ''}
          </span>
          {x.verified ? (
            <span className="rounded-full bg-primary px-2 font-semibold text-canvas">
              ✓ Verified
            </span>
          ) : x.method === 'camera' ? (
            <span className="text-right text-muted">
              Unverified: {REASON[x.unverifiedReason ?? 'check_error']}
            </span>
          ) : (
            <span className="text-muted">{x.method === 'timer' ? 'Timer' : 'Manual'}</span>
          )}
        </li>
      ))}
      {pending.map((x, i) => (
        <li
          key={`p-${i}`}
          data-testid="set-row"
          data-verified="pending"
          className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-muted/60 p-2"
        >
          <span>
            {EXERCISE_LABEL[x.exercise]}: {x.reps} reps ({x.method}
            {x.corrected ? ', corrected' : ''})
          </span>
          <span className="text-muted">Checked when you save</span>
        </li>
      ))}
    </ul>
  )
}
