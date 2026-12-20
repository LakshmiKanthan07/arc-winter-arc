import { useCallback, useState } from 'react'
import { useApi } from '../api/context'
import type { BodyFields, Profile } from '../api/types'
import { LEVEL_TEXT } from '../lib/body'
import { AsyncView } from './AsyncView'
import { BodyForm } from './BodyForm'

const NONE: BodyFields = { heightCm: null, weightKg: null, birthYear: null, fitnessLevel: null }
const body = (p: Profile): BodyFields => ({
  heightCm: p.heightCm ?? null,
  weightKg: p.weightKg ?? null,
  birthYear: p.birthYear ?? null,
  fitnessLevel: p.fitnessLevel ?? null,
})

/** Settings: view, edit or clear the §6.8 body details. Private: never shared. */
export function AboutYouCard() {
  const api = useApi()
  const load = useCallback(() => api.getProfile(), [api])
  return (
    <article className="rounded-xl bg-surface p-4" data-testid="about-you-card">
      <h2 className="font-semibold">About you</h2>
      <p className="mt-1 text-sm text-muted">
        Optional and private: never shared with groups or on the leaderboard.
      </p>
      <AsyncView load={load}>{(p) => <AboutYou profile={p} />}</AsyncView>
    </article>
  )
}

function AboutYou({ profile: first }: { profile: Profile }) {
  const api = useApi()
  const [profile, setProfile] = useState(first)
  const [editing, setEditing] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const b = body(profile)

  async function save(next: BodyFields, done: string) {
    const { name, trainingDays, timezone, locationConsent, faceConsent } = profile
    setProfile(
      await api.putProfile({ name, trainingDays, timezone, locationConsent, faceConsent, ...next }),
    )
    setEditing(false)
    setMsg(done)
  }

  if (editing)
    return (
      <div className="mt-3">
        <BodyForm
          initial={b}
          submitLabel="Save"
          onSave={(next) => save(next, 'Saved.')}
          extra={
            <div className="flex justify-between">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="min-h-11 font-semibold text-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="about-you-clear"
                onClick={() =>
                  save(NONE, 'Cleared.').catch(() => setMsg('Couldn’t clear. Try again.'))
                }
                className="min-h-11 font-semibold text-primary"
              >
                Clear all
              </button>
            </div>
          }
        />
      </div>
    )

  const rows: [string, string | null][] = [
    ['Height', b.heightCm ? `${b.heightCm} cm` : null],
    ['Weight', b.weightKg ? `${b.weightKg} kg` : null],
    ['Birth year', b.birthYear ? String(b.birthYear) : null],
    ['Fitness level', b.fitnessLevel ? LEVEL_TEXT[b.fitnessLevel] : null],
  ]
  return (
    <div className="mt-3 flex flex-col gap-2">
      <dl className="grid grid-cols-2 gap-2 text-sm" data-testid="about-you-values">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-muted">{k}</dt>
            <dd className="font-semibold">{v ?? 'Not set'}</dd>
          </div>
        ))}
      </dl>
      <button
        type="button"
        data-testid="about-you-edit"
        onClick={() => {
          setMsg(null)
          setEditing(true)
        }}
        className="min-h-11 self-start font-semibold text-primary"
      >
        Edit
      </button>
      {msg && (
        <p role="status" data-testid="about-you-message" className="text-sm">
          {msg}
        </p>
      )}
    </div>
  )
}
