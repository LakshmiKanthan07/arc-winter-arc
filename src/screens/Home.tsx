import { useState } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api/context'
import type { DayOutcome, Insights, RiskLevel, Suggestion } from '../api/types'
import { suggestionText } from './copy'
import { AsyncView } from '../components/AsyncView'

const RISK_LABEL: Record<RiskLevel, string> = {
  insufficient_data: 'Not enough data yet',
  low: 'Low risk',
  moderate: 'Moderate risk',
  high: 'High risk',
}

const OUTCOME_STYLE: Record<DayOutcome, string> = {
  completed: 'bg-action text-white',
  missed: 'bg-fire/20 text-navy',
  pending: 'border-2 border-action text-action',
  rest: 'bg-navy/5 text-navy/50',
}

export function Home() {
  const api = useApi()
  return (
    <section data-testid="home-screen" className="flex flex-col gap-4 p-4">
      <h1 className="font-heading text-4xl font-bold uppercase">Your arc</h1>
      <AsyncView load={api.getInsights}>{(data) => <HomeContent data={data} />}</AsyncView>
      <Link
        to="/live"
        data-testid="start-button"
        className="rounded-xl bg-fire p-4 text-center font-heading text-2xl font-bold uppercase text-white"
      >
        Start workout
      </Link>
      <div className="grid grid-cols-2 gap-3">
        <Link
          to="/checkin"
          data-testid="checkin-button"
          className="rounded-xl bg-navy p-4 text-center font-semibold text-white"
        >
          Check in
        </Link>
        <Link
          to="/log"
          data-testid="log-button"
          className="rounded-xl bg-action p-4 text-center font-semibold text-white"
        >
          Log workout
        </Link>
      </div>
    </section>
  )
}

const RISK_STYLE: Record<RiskLevel, string> = {
  insufficient_data: 'bg-white',
  low: 'bg-white border-l-4 border-action',
  moderate: 'bg-white border-l-4 border-fire/60',
  high: 'bg-fire/10 border-l-4 border-fire',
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
      <article className={`rounded-xl p-4 ${RISK_STYLE[risk.level]}`} data-testid="risk-card">
        <h2
          className="font-heading text-3xl font-bold uppercase"
          data-testid="risk-level"
          data-risk={risk.level}
        >
          {RISK_LABEL[risk.level]}
        </h2>
        {risk.level === 'insufficient_data' ? (
          <p className="text-navy/70">
            Log a couple of weeks and ARC will show how your routine is holding up.
          </p>
        ) : (
          <>
            {RISK_LEAD[risk.level] && <p className="mt-1">{RISK_LEAD[risk.level]}</p>}
            {(risk.plannedDays !== undefined || risk.missedInARow) && (
              <div className="mt-3 flex flex-wrap gap-2" data-testid="risk-stats">
                {risk.plannedDays !== undefined && (
                  <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold">
                    {risk.completedDays ?? 0} of {risk.plannedDays} done · 14 days
                  </span>
                )}
                {!!risk.missedInARow && (
                  <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold">
                    {risk.missedInARow} missed in a row
                  </span>
                )}
              </div>
            )}
            <h3 className="mt-3 text-sm font-semibold text-navy/70">Why</h3>
            <ul data-testid="risk-reasons" className="list-disc pl-5">
              {risk.reasons.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </>
        )}
        <p className="mt-2 text-xs text-navy/50">
          Worked out by simple rules from your logs, not AI.
        </p>
      </article>

      {data.suggestion && <SuggestionCard suggestion={data.suggestion} onAnswered={refresh} />}

      <article className="rounded-xl bg-white p-4">
        <WeekArc done={doneThisWeek} goal={data.determination.weeklyCap} />
        <ol aria-label="This week" className="mt-3 flex justify-between gap-1">
          {data.week.map((d) => {
            const day = new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, {
              weekday: 'narrow',
            })
            return (
              <li
                key={d.date}
                title={`${d.date}: ${d.outcome}`}
                className={`flex h-10 flex-1 items-center justify-center rounded-full text-sm font-semibold ${OUTCOME_STYLE[d.outcome]}`}
              >
                {day}
                <span className="sr-only"> {d.outcome}</span>
              </li>
            )
          })}
        </ol>
      </article>

      <div className="grid grid-cols-2 gap-3">
        <Stat label="Streak" value={data.streak} testId="streak" />
        <Stat
          label="Determination this week"
          value={data.determination.weekPoints}
          testId="determination-score"
        />
      </div>
    </>
  )
}

/** Half-ring showing this week's sessions against the weekly goal. */
function WeekArc({ done, goal }: { done: number; goal: number }) {
  const pct = goal > 0 ? Math.min(1, done / goal) : 0
  return (
    <div className="relative mx-auto w-56" data-testid="week-arc">
      <svg viewBox="0 0 200 110" className="w-full" aria-hidden>
        <path
          d="M 15 100 A 85 85 0 0 1 185 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="16"
          strokeLinecap="round"
          className="text-navy/10"
        />
        <path
          d="M 15 100 A 85 85 0 0 1 185 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="16"
          strokeLinecap="round"
          pathLength={100}
          strokeDasharray="100"
          strokeDashoffset={100 - pct * 100}
          className={`${pct >= 1 ? 'text-fire' : 'text-action'} motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700`}
        />
      </svg>
      <p className="absolute inset-x-0 bottom-0 text-center">
        <span className="font-heading text-4xl font-bold" data-testid="weekly-goal">
          {done} of {goal}
        </span>
        <span className="block text-sm text-navy/60">sessions this week</span>
      </p>
    </div>
  )
}

function Stat({ label, value, testId }: { label: string; value: number; testId: string }) {
  return (
    <div className="rounded-xl bg-white p-4">
      <p className="text-sm text-navy/60">{label}</p>
      <p className="font-heading text-4xl font-bold" data-testid={testId}>
        {value}
      </p>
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
      className="-mt-2 rounded-xl border-2 border-action bg-white p-4"
    >
      <h2 className="font-heading text-xl font-bold uppercase text-action">One thing to try</h2>
      <p className="mt-1">{suggestionText(suggestion)}</p>
      {response === 'pending' ? (
        <div className="mt-3 flex gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => answer('accepted')}
            data-testid="suggestion-accept"
            className="min-h-11 flex-1 rounded-lg bg-action font-semibold text-white disabled:opacity-60"
          >
            Accept
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => answer('rejected')}
            data-testid="suggestion-reject"
            className="min-h-11 flex-1 rounded-lg bg-navy/10 font-semibold disabled:opacity-60"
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
        <p role="alert" className="mt-2 text-fire">
          {error}
        </p>
      )}
    </article>
  )
}
