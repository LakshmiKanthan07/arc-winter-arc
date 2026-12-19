import { useCallback } from 'react'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from 'recharts'
import { useApi } from '../api/context'
import type { Exercise, Insights, Session } from '../api/types'
import { AsyncView } from '../components/AsyncView'
import { repsByWeek, shortDate, usualDays } from '../lib/progress'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EXERCISES: { key: Exercise; label: string; color: string }[] = [
  { key: 'squat', label: 'Squats', color: '#1F55C4' },
  { key: 'pushup', label: 'Push-ups', color: '#0F2038' },
  { key: 'curl', label: 'Curls', color: '#C2410C' },
]

/** Progress (F7): six weeks of consistency, reps per exercise, usual week, best set, what changed. */
export function Progress() {
  const api = useApi()
  const load = useCallback(() => Promise.all([api.getInsights(), api.getSessions()]), [api])
  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="stat text-5xl">Progress</h1>
      <Link
        to="/recap"
        data-testid="recap-link"
        className="flex min-h-11 items-center justify-between rounded-xl bg-navy px-4 py-3 font-semibold text-white"
      >
        Your Winter Arc recap and badges
        <span aria-hidden>›</span>
      </Link>
      <AsyncView
        load={load}
        isEmpty={([, sessions]) => sessions.length === 0}
        empty={
          <p className="text-navy/70">
            No workouts logged yet. Your last six weeks will show here.
          </p>
        }
      >
        {([insights, sessions]) => <ProgressContent insights={insights} sessions={sessions} />}
      </AsyncView>
    </section>
  )
}

function ProgressContent({ insights, sessions }: { insights: Insights; sessions: Session[] }) {
  const weeks = insights.progress
  const consistency = weeks.map((w) => ({
    week: shortDate(w.weekStart),
    pct: w.plannedDays ? Math.round((w.completedDays / w.plannedDays) * 100) : 0,
  }))
  const reps = repsByWeek(
    weeks.map((w) => w.weekStart),
    sessions,
  )
  const best = weeks.reduce<Insights['progress'][number]['bestSet']>(
    (b, w) => (w.bestSet && (!b || w.bestSet.reps > b.reps) ? w.bestSet : b),
    null,
  )
  const usual = usualDays(sessions)
  const last = weeks.at(-1)
  const before = weeks.slice(0, -1)
  const avgBefore = before.length
    ? before.reduce((n, w) => n + w.completedDays, 0) / before.length
    : null

  const avgPct = consistency.length
    ? Math.round(consistency.reduce((n, w) => n + w.pct, 0) / consistency.length)
    : 0
  const lastReps = reps.at(-1)
  const totalReps = reps.reduce(
    (n, w) => n + EXERCISES.reduce((m, e) => m + (w[e.key] as number), 0),
    0,
  )

  return (
    <>
      <Card title="Consistency, last six weeks" testId="chart-consistency">
        <ChartText
          summary={`Week of ${consistency.at(-1)?.week}: ${consistency.at(-1)?.pct ?? 0}% of planned sessions done; ${avgPct}% on average over ${consistency.length} weeks.`}
          caption="Planned sessions done, by week"
          head={['Week', 'Done']}
          rows={consistency.map((w) => [w.week, `${w.pct}%`])}
        />
        <div aria-hidden>
          <BarChart responsive data={consistency} style={{ width: '100%', height: 180 }}>
            <CartesianGrid vertical={false} strokeOpacity={0.2} />
            <XAxis dataKey="week" fontSize={11} />
            <YAxis domain={[0, 100]} unit="%" fontSize={11} width={40} />
            <Tooltip formatter={(v) => `${v}%`} />
            <Bar
              dataKey="pct"
              name="Planned days done"
              fill="#1F55C4"
              radius={4}
              isAnimationActive={false}
            />
          </BarChart>
        </div>
      </Card>

      <Card title="Reps per exercise" testId="chart-reps">
        <ChartText
          summary={`Week of ${lastReps?.week}: ${EXERCISES.map((e) => `${lastReps?.[e.key] ?? 0} ${e.label.toLowerCase()}`).join(', ')}. ${totalReps} reps in ${reps.length} weeks.`}
          caption="Reps per exercise, by week"
          head={['Week', ...EXERCISES.map((e) => e.label)]}
          rows={reps.map((w) => [String(w.week), ...EXERCISES.map((e) => String(w[e.key]))])}
        />
        <div aria-hidden>
          <BarChart responsive data={reps} style={{ width: '100%', height: 200 }}>
            <CartesianGrid vertical={false} strokeOpacity={0.2} />
            <XAxis dataKey="week" fontSize={11} />
            <YAxis fontSize={11} width={40} />
            <Tooltip />
            <Legend />
            {EXERCISES.map((e) => (
              <Bar
                key={e.key}
                dataKey={e.key}
                name={e.label}
                stackId="r"
                fill={e.color}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card title="Best set" testId="best-set">
          <p className="font-heading text-3xl font-bold">
            {best ? `${best.reps} ${EXERCISES.find((e) => e.key === best.exercise)?.label}` : '–'}
          </p>
        </Card>
        <Card title="Usual week" testId="usual-week">
          <p className="font-semibold">
            {usual.length ? usual.map((d) => DAYS[d]).join(', ') : 'Not settled yet'}
          </p>
        </Card>
      </div>

      {last && avgBefore !== null && (
        <Card title="What changed" testId="what-changed">
          <p>
            Last week you did {last.completedDays} of {last.plannedDays} planned sessions. Before
            that you averaged {avgBefore.toFixed(1)} a week.
          </p>
        </Card>
      )}
    </>
  )
}

/** Text alternative for a chart: a visible one-line summary and a table for screen readers. */
function ChartText({
  summary,
  caption,
  head,
  rows,
}: {
  summary: string
  caption: string
  head: string[]
  rows: string[][]
}) {
  return (
    <>
      <p className="mb-2 text-sm" data-testid="chart-summary">
        {summary}
      </p>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]}>
              {r.map((c, i) =>
                i === 0 ? (
                  <th key={i} scope="row">
                    {c}
                  </th>
                ) : (
                  <td key={i}>{c}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function Card({
  title,
  testId,
  children,
}: {
  title: string
  testId: string
  children: React.ReactNode
}) {
  return (
    <article className="rounded-xl bg-white p-4" data-testid={testId}>
      <h2 className="mb-2 text-sm font-semibold text-navy/70">{title}</h2>
      {children}
    </article>
  )
}
