import { useState } from 'react'
import { Link } from 'react-router'
import { useApi } from '../api/context'
import type { DayOutcome, Insights, RiskLevel, Suggestion } from '../api/types.tmp'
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

function HomeContent({ data }: { data: Insights }) {
  return (
    <>
      {data.week && (
        <ol aria-label="This week" className="flex justify-between gap-1">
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
      )}

      <div className="grid grid-cols-2 gap-3">
        <Stat label="Streak" value={data.streak} testId="streak" />
        <Stat
          label="Determination this week"
          value={data.determination.weekPoints}
          testId="determination-score"
        />
      </div>

      <article
        className={`rounded-xl bg-white p-4 ${data.risk.level === 'high' ? 'border-l-4 border-fire' : ''}`}
      >
        <h2
          className="font-heading text-2xl font-bold uppercase"
          data-testid="risk-level"
          data-risk={data.risk.level}
        >
          {RISK_LABEL[data.risk.level]}
        </h2>
        {data.risk.level === 'insufficient_data' ? (
          <p className="text-navy/70">
            Log a couple of weeks and ARC will show how your routine is holding up.
          </p>
        ) : (
          <ul data-testid="risk-reasons" className="mt-1 list-disc pl-5">
            {data.risk.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-navy/50">
          Worked out by simple rules from your logs, not AI.
        </p>
      </article>

      {data.suggestion && <SuggestionCard suggestion={data.suggestion} />}
    </>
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

function SuggestionCard({ suggestion }: { suggestion: Suggestion }) {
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
      className="rounded-xl bg-white p-4"
    >
      <h2 className="font-heading text-xl font-bold uppercase">One thing to try</h2>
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
          {response === 'accepted' ? 'Accepted. Nice.' : 'No problem, maybe later.'}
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
