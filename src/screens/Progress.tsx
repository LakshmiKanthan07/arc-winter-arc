import { useCallback, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { addDays } from '../../shared/rules/dates'
import { bmiApplies, kgToLb } from '../../shared/rules/body'
import { localDate } from '../forms/schemas'
import { BMI_NOTE, BMI_UNDER_18_NOTE, parseWeight, type WeightUnit } from '../lib/body'
import { useApi } from '../api/context'
import type { Exercise, Insights, Profile, Session, WeightEntry } from '../api/types'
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
      <WeightCard />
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

/** Spec §6.8 weight log: a neutral trend. No target, no gain/lose wording, no streak or points. */
function WeightCard() {
  const api = useApi()
  const load = useCallback(() => Promise.all([api.getWeights(), api.getProfile()]), [api])
  return (
    <Card title="Weight" testId="weight-card">
      <AsyncView load={load}>
        {([weights, profile]) => <Weight first={weights} profile={profile} />}
      </AsyncView>
    </Card>
  )
}

function Weight({ first, profile }: { first: WeightEntry[]; profile: Profile }) {
  const api = useApi()
  const [weights, setWeights] = useState(first)
  const [day, setDay] = useState<'today' | 'yesterday'>('today')
  const [unit, setUnit] = useState<WeightUnit>('kg')
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const today = localDate()

  async function log(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const kg = parseWeight(String(new FormData(form).get('weight') ?? ''), unit)
    setSaved(null)
    if (typeof kg === 'string') return setError(kg)
    setError(null)
    setBusy(true)
    try {
      const entry = await api.putWeight(day === 'today' ? today : addDays(today, -1), kg)
      setWeights((cur) =>
        [...cur.filter((w) => w.date !== entry.date), entry].sort((a, b) =>
          a.date.localeCompare(b.date),
        ),
      )
      form.reset()
      setSaved(`Logged ${entry.weightKg} kg for ${shortDate(entry.date)}.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t save. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const shown = (kg: number) => (unit === 'kg' ? `${kg} kg` : `${kgToLb(kg)} lb`)
  const data = weights.map((w) => ({
    date: shortDate(w.date),
    value: unit === 'kg' ? w.weightKg : kgToLb(w.weightKg),
  }))
  const firstW = weights[0]
  const lastW = weights.at(-1)
  const under18 = profile.birthYear != null && !bmiApplies(profile.birthYear, today)

  return (
    <div className="flex flex-col gap-3">
      {firstW && lastW ? (
        <div data-testid="weight-trend">
          <ChartText
            summary={
              weights.length === 1
                ? `One weigh-in: ${shown(lastW.weightKg)} on ${shortDate(lastW.date)}.`
                : `${weights.length} weigh-ins from ${shortDate(firstW.date)} to ${shortDate(lastW.date)}. First ${shown(firstW.weightKg)}, latest ${shown(lastW.weightKg)}.`
            }
            caption="Weigh-ins by date"
            head={['Date', unit === 'kg' ? 'Weight (kg)' : 'Weight (lb)']}
            rows={data.map((d) => [d.date, String(d.value)])}
          />
          {weights.length > 1 && (
            <div aria-hidden>
              <LineChart responsive data={data} style={{ width: '100%', height: 160 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" fontSize={12} />
                <YAxis
                  domain={[
                    (min: number) => Math.floor(min - 2),
                    (max: number) => Math.ceil(max + 2),
                  ]}
                  allowDecimals={false}
                  width={36}
                  fontSize={12}
                />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="value"
                  name={unit}
                  stroke="#0F2038"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </div>
          )}
        </div>
      ) : (
        <p className="text-navy/70" data-testid="weight-empty">
          No weigh-ins yet. Log one whenever you like; a trend shows from the second.
        </p>
      )}

      <form onSubmit={log} noValidate className="flex flex-col gap-2" data-testid="weight-form">
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="sr-only">Which day?</legend>
          {(['today', 'yesterday'] as const).map((d) => (
            <label key={d}>
              <input
                type="radio"
                name="weight-day"
                checked={day === d}
                onChange={() => setDay(d)}
                className="peer sr-only"
                data-testid={`weight-day-${d}`}
              />
              <span className="block min-h-11 rounded-lg bg-icy p-3 text-center text-sm font-semibold peer-checked:bg-navy peer-checked:text-white peer-focus-visible:ring-2">
                {d === 'today' ? 'Today' : 'Yesterday'}
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex items-end gap-2">
          <label className="flex flex-1 flex-col gap-1 text-sm font-semibold">
            Weight ({unit})
            <input
              name="weight"
              inputMode="decimal"
              data-testid="weight-input"
              className="rounded-lg border border-navy/20 bg-white p-3 text-base font-normal"
            />
          </label>
          <div
            role="radiogroup"
            aria-label="Weight unit"
            className="flex rounded-lg bg-navy/10 p-0.5"
          >
            {(['kg', 'lb'] as const).map((u) => (
              <button
                key={u}
                type="button"
                role="radio"
                aria-checked={unit === u}
                data-testid={`weight-unit-${u}`}
                onClick={() => setUnit(u)}
                className={`min-h-11 min-w-11 rounded-md text-sm font-semibold ${unit === u ? 'bg-white shadow-sm' : 'text-navy/70'}`}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
        {error && (
          <p role="alert" data-testid="weight-error" className="text-sm text-ember">
            {error}
          </p>
        )}
        {saved && (
          <p role="status" data-testid="weight-saved" className="text-sm">
            {saved}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          data-testid="weight-log"
          className="min-h-11 rounded-lg bg-action font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Log weight'}
        </button>
      </form>

      {profile.bmi != null && !under18 ? (
        <div data-testid="bmi">
          <p>
            BMI <span className="font-heading text-xl font-semibold">{profile.bmi}</span>
          </p>
          <p className="text-sm text-navy/70">{BMI_NOTE}</p>
        </div>
      ) : (
        under18 && (
          <p data-testid="bmi-under-18" className="text-sm text-navy/70">
            {BMI_UNDER_18_NOTE}
          </p>
        )
      )}
    </div>
  )
}
