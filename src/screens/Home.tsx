import { useState } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api/context'
import { localDate } from '../forms/schemas'
import type { DayOutcome, Insights, RiskLevel, Session, Suggestion } from '../api/types'
import { suggestionText } from './copy'
import { AsyncView } from '../components/AsyncView'

const RISK_LABEL: Record<RiskLevel, string> = {
  insufficient_data: 'Not enough data yet',
  low: 'Low risk',
  moderate: 'Moderate risk',
  high: 'High risk',
}

const OUTCOME_STYLE: Record<DayOutcome, string> = {
  completed: 'bg-primary text-canvas',
  missed: 'bg-secondary/20 text-ink',
  pending: 'border-2 border-primary text-primary',
  rest: 'bg-canvas text-muted',
}

export function Home() {
  const api = useApi()
  return (
    <section data-testid="home-screen" className="flex flex-col gap-4 pb-4">
      <header className="border-b border-line bg-surface px-4 pt-6 pb-5">
        <h1 className="stat text-5xl">Your arc</h1>
        <p className="mt-1 text-muted">Show up, even when it’s cold.</p>
        <Link
          to="/live"
          data-testid="start-button"
          className="mt-5 block rounded-xl bg-primary p-4 text-center font-heading text-2xl font-bold italic text-canvas"
        >
          Start workout
        </Link>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Link
            to="/checkin"
            data-testid="checkin-button"
            className="rounded-xl border border-muted/60 p-3 text-center font-semibold"
          >
            Check in
          </Link>
          <Link
            to="/log"
            data-testid="log-button"
            className="rounded-xl border border-muted/60 p-3 text-center font-semibold"
          >
            Log workout
          </Link>
        </div>
      </header>
      <div className="flex flex-col gap-4 px-4">
        <AsyncView load={api.getInsights}>{(data) => <HomeContent data={data} />}</AsyncView>
        <h2 className="mt-2 font-heading text-2xl font-bold">Recent sessions</h2>
        <AsyncView
          load={api.getSessions}
          isEmpty={(s) => s.length === 0}
          empty={
            <p className="rounded-xl bg-surface p-4 text-muted">
              No sessions yet. Each workout you log shows up here.
            </p>
          }
        >
          {(sessions) => <Feed sessions={sessions} />}
        </AsyncView>
      </div>
    </section>
  )
}

const RISK_STYLE: Record<RiskLevel, string> = {
  insufficient_data: 'bg-surface',
  low: 'bg-surface border-l-4 border-primary',
  moderate: 'bg-surface border-l-4 border-secondary/60',
  high: 'bg-surface border-l-4 border-secondary',
}

const RISK_LEAD: Partial<Record<RiskLevel, string>> = {
  high: 'Your routine is slipping. One small change can get it back on track.',
  moderate: 'A few sessions slipped. Worth a small adjustment.',
  low: 'Your routine is holding up well.',
}

function HomeContent({ data: initial }: { data: Insights }) {
  const api = useApi()
  const [data, setData] = useState(initial)
  // After an answer, reload so an accepted target shows in the weekly goal straight away.
  const refresh = () => api.getInsights().then(setData, () => {})
  const { risk } = data
  const doneThisWeek = data.week.filter((d) => d.outcome === 'completed').length

  return (
    <>
      <article className="rounded-xl bg-surface">
        <div className="grid grid-cols-3 divide-x divide-line py-4 text-center">
          <Stat label="day streak" value={data.streak} testId="streak" fire={data.streak > 0} />
          <Stat
            label="sessions this week"
            value={`${doneThisWeek} of ${data.determination.weeklyCap}`}
            testId="weekly-goal"
          />
          <Stat
            label="points this week"
            value={data.determination.weekPoints}
            testId="determination-score"
          />
        </div>
        <ol aria-label="This week" className="flex justify-between gap-1 border-t border-line p-3">
          {data.week.map((d) => {
            const today = localDate()
            const day = new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, {
              weekday: 'narrow',
            })
            const isToday = d.date === today
            return (
              <li
                key={d.date}
                title={`${d.date}: ${d.outcome}`}
                aria-current={isToday ? 'date' : undefined}
                data-testid={isToday ? 'week-today' : undefined}
                className={`relative flex h-9 flex-1 items-center justify-center rounded-full text-sm font-semibold ${OUTCOME_STYLE[d.outcome]}`}
              >
                {day}
                <span className="sr-only">
                  {' '}
                  {d.outcome}
                  {isToday && ', today'}
                </span>
                {isToday && (
                  <span aria-hidden className="absolute -bottom-2 size-1.5 rounded-full bg-ink" />
                )}
              </li>
            )
          })}
        </ol>
      </article>

      <article className={`rounded-xl p-4 ${RISK_STYLE[risk.level]}`} data-testid="risk-card">
        <h2
          className="font-heading text-3xl font-bold"
          data-testid="risk-level"
          data-risk={risk.level}
        >
          {RISK_LABEL[risk.level]}
        </h2>
        {risk.level === 'insufficient_data' ? (
          <p className="text-muted">
            Log a couple of weeks and ARC will show how your routine is holding up.
          </p>
        ) : (
          <>
            {RISK_LEAD[risk.level] && <p className="mt-1">{RISK_LEAD[risk.level]}</p>}
            {(risk.plannedDays !== undefined || risk.missedInARow) && (
              <div className="mt-3 flex flex-wrap gap-2" data-testid="risk-stats">
                {risk.plannedDays !== undefined && (
                  <span className="rounded-full bg-canvas px-3 py-1 text-sm font-semibold">
                    {risk.completedDays ?? 0} of {risk.plannedDays} done · 14 days
                  </span>
                )}
                {!!risk.missedInARow && (
                  <span className="rounded-full bg-canvas px-3 py-1 text-sm font-semibold">
                    {risk.missedInARow} missed in a row
                  </span>
                )}
              </div>
            )}
            <h3 className="mt-3 text-sm font-semibold text-muted">Why</h3>
            <ul data-testid="risk-reasons" className="list-disc pl-5">
              {risk.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-2 text-xs text-muted">
          Worked out by simple rules from your logs, not AI.
        </p>
      </article>

      {data.suggestion && <SuggestionCard suggestion={data.suggestion} onAnswered={refresh} />}
    </>
  )
}

function Stat({
  label,
  value,
  testId,
  fire = false,
}: {
  label: string
  value: number | string
  testId: string
  fire?: boolean
}) {
  return (
    <div className="px-2">
      <p className={`stat text-4xl ${fire ? 'text-secondary' : ''}`} data-testid={testId}>
        {value}
      </p>
      <p className="mt-1 text-xs text-muted">{label}</p>
    </div>
  )
}

const STATUS_TEXT: Record<Session['status'], string> = {
  done: 'Done',
  shorter: 'Shorter',
  skipped: 'Skipped',
}
const EXERCISE_TEXT: Record<string, string> = { squat: 'Squats', pushup: 'Push-ups', curl: 'Curls' }

/** Session length with a unit: "40 min", "1 h 5 min". */
const minutes = (sec: number) => {
  const m = Math.round(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`
}

/** Recent sessions as a training log: newest first, one panel, hairline between entries. */
function Feed({ sessions }: { sessions: Session[] }) {
  const recent = [...sessions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
  return (
    <ol data-testid="session-feed" className="divide-y divide-line rounded-xl bg-surface">
      {recent.map((s) => {
        const reps = s.sets.reduce((n, set) => n + set.reps, 0)
        const verified = s.sets.filter((set) => set.verified).length
        const names = [...new Set(s.sets.map((set) => EXERCISE_TEXT[set.exercise] ?? set.exercise))]
        return (
          <li key={s.sessionId} className="p-4" data-testid="feed-entry">
            <p className="flex items-center justify-between text-sm text-muted">
              {new Date(`${s.date}T00:00:00`).toLocaleDateString(undefined, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })}
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-semibold ${s.status === 'skipped' ? 'bg-canvas' : 'bg-primary/10 text-primary'}`}
              >
                {STATUS_TEXT[s.status]}
              </span>
            </p>
            <h3 className="mt-1 font-heading text-xl font-bold">
              {s.status === 'skipped'
                ? 'Rest taken'
                : names.length
                  ? names.join(', ')
                  : 'Logged by hand'}
            </h3>
            {/* Hand logs have no sets or time: show only numbers that were recorded. */}
            {s.status !== 'skipped' && (s.sets.length > 0 || s.durationSec > 0) && (
              <dl className="mt-2 flex gap-5">
                {s.sets.length > 0 && <FeedStat label="Reps" value={reps} />}
                {s.durationSec > 0 && <FeedStat label="Time" value={minutes(s.durationSec)} />}
                {s.sets.length > 0 && <FeedStat label="Sets" value={s.sets.length} />}
              </dl>
            )}
            {(s.checkInId || verified > 0) && (
              <p className="mt-2 flex gap-3 text-xs font-semibold text-primary">
                {s.checkInId && <span>At the gym ✓</span>}
                {verified > 0 && (
                  <span>
                    {verified} verified {verified === 1 ? 'set' : 'sets'}
                  </span>
                )}
              </p>
            )}
          </li>
        )
      })}
    </ol>
  )
}

function FeedStat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="stat text-2xl">{value}</dd>
    </div>
  )
}

function SuggestionCard({
  suggestion,
  onAnswered,
}: {
  suggestion: Suggestion
  onAnswered: () => void
}) {
  const api = useApi()
  const [response, setResponse] = useState(suggestion.response)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function answer(r: 'accepted' | 'rejected') {
    setBusy(true)
    setError(null)
    try {
      await api.respondSuggestion(suggestion.suggestionId, r)
      setResponse(r)
      onAnswered()
    } catch {
      setError('Couldn’t save your answer. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <article
      data-testid="suggestion"
      data-type={suggestion.type}
      className="rounded-xl border-2 border-primary bg-surface p-4"
    >
      <h2 className="font-heading text-xl font-bold text-primary">One thing to try</h2>
      <p className="mt-1">{suggestionText(suggestion)}</p>
      {response === 'pending' ? (
        <div className="mt-3 flex gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => answer('accepted')}
            data-testid="suggestion-accept"
            className="min-h-11 flex-1 rounded-lg bg-primary font-semibold text-canvas disabled:opacity-60"
          >
            Accept
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => answer('rejected')}
            data-testid="suggestion-reject"
            className="min-h-11 flex-1 rounded-lg bg-line font-semibold disabled:opacity-60"
          >
            Not now
          </button>
        </div>
      ) : (
        <p className="mt-2 font-semibold" data-testid="suggestion-response">
          {response === 'rejected'
            ? 'No problem, maybe later.'
            : suggestion.type === 'lower_target' && suggestion.proposedWeeklyGoal
              ? `Accepted. Your weekly goal is now ${suggestion.proposedWeeklyGoal}.`
              : 'Accepted. Nice.'}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-secondary">
          {error}
        </p>
      )}
    </article>
  )
}
