// Drop-off risk (spec §6.1). Transparent rules over the last 14 days, not a prediction model.

export type RiskLevel = 'insufficient_data' | 'low' | 'moderate' | 'high'

export interface RiskDay {
  date: string
  planned: boolean
  completed: boolean
}

export interface RiskInput {
  /** The window's finished days (today only if already completed); pending days left out. */
  days: RiskDay[]
  /** Weekly average motivation, oldest → newest. Needs ≥ 3 weeks for the trend trigger. */
  weeklyMotivation?: number[]
  /** Days since the profile/first session. */
  historyDays: number
}

export interface RiskStats {
  plannedDays: number
  completedDays: number
  /** null when nothing was planned in the window. */
  completionPct: number | null
  missedInARow: number
}

export const MIN_HISTORY_DAYS = 14
const ORDER: RiskLevel[] = ['low', 'moderate', 'high']

/** Planned days missed most recently in a row (unplanned days skipped). */
export const trailingMisses = (days: RiskDay[]): number => {
  let n = 0
  for (const d of [...days].sort((a, b) => b.date.localeCompare(a.date))) {
    if (!d.planned) continue
    if (d.completed) break
    n++
  }
  return n
}

export const riskStats = (days: RiskDay[]): RiskStats => {
  const planned = days.filter((d) => d.planned)
  const completed = planned.filter((d) => d.completed).length
  return {
    plannedDays: planned.length,
    completedDays: completed,
    completionPct: planned.length ? Math.round((completed / planned.length) * 1000) / 10 : null,
    missedInARow: trailingMisses(days),
  }
}

export const computeRisk = (
  r: RiskInput,
): { level: RiskLevel; reasons: string[]; stats: RiskStats } => {
  const stats = riskStats(r.days)
  if (r.historyDays < MIN_HISTORY_DAYS) return { level: 'insufficient_data', reasons: [], stats }

  const fired: [RiskLevel, string][] = []
  if (stats.plannedDays > 0) {
    const ratio = stats.completedDays / stats.plannedDays
    const done = `${stats.completedDays} of ${stats.plannedDays} planned sessions done in the last 14 days`
    if (ratio < 0.5) fired.push(['high', `Only ${done}`])
    else if (ratio < 0.75) fired.push(['moderate', done.charAt(0).toUpperCase() + done.slice(1)])
  }
  if (stats.missedInARow >= 3)
    fired.push(['high', `${stats.missedInARow} planned sessions missed in a row`])
  const m = r.weeklyMotivation ?? []
  if (m.length >= 3) {
    const [a, b, c] = m.slice(-3) as [number, number, number]
    if (b < a && c < b) fired.push(['moderate', 'Average motivation has dropped two weeks running'])
  }

  const level = fired.reduce<RiskLevel>(
    (lvl, [l]) => (ORDER.indexOf(l) > ORDER.indexOf(lvl) ? l : lvl),
    'low',
  )
  return { level, reasons: fired.map(([, why]) => why), stats }
}
