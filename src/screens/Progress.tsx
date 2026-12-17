import { useCallback } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Tooltip, XAxis, YAxis } from 'recharts'
import { useApi } from '../api/context'
import type { Exercise, Insights, Session } from '../api/types.tmp'
import { AsyncView } from '../components/AsyncView'
import { repsByWeek, shortDate, usualDays } from '../lib/progress'

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const EXERCISES: { key: Exercise; label: string; color: string }[] = [
  { key: 'squat', label: 'Squats', color: '#1F55C4' },
  { key: 'pushup', label: 'Push-ups', color: '#0F2038' },
  { key: 'curl', label: 'Curls', color: '#F97316' },
]

/** Progress (F7): six weeks of consistency, reps per exercise, usual week, best set, what changed. */
export function Progress() {
  const api = useApi()
  const load = useCallback(() => Promise.all([api.getInsights(), api.getSessions()]), [api])
  return (
    <section className="flex flex-col gap-4 p-4">
      <h1 className="font-heading text-4xl font-bold uppercase">Progress</h1>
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

  return (
    <>
      <Card title="Consistency, last six weeks" testId="chart-consistency">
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
      </Card>

      <Card title="Reps per exercise" testId="chart-reps">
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
