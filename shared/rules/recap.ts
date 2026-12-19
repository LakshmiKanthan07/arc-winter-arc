// Winter Arc season recap and milestone badges. Rules, not AI: every number is a count of the user's own records.
// Private to the user. It leaves out risk, reasons, sleep and motivation, so it is safe to share as a card.
import { addDays, weekStart } from './dates'
import { dayRules, type SummaryInput } from './insights'
import { DEFAULT_BANDS } from './score'

/** The season is the user's history, at most this many days back (one query per table). */
export const SEASON_MAX_DAYS = 180
/** "Cold" = the coldest Determination band (feels-like below 10 °C by default). */
export const COLD_BELOW_C = DEFAULT_BANDS[0]!.belowC
export const STREAK_WEEKS = 4

export const BADGES = [
  'first_session',
  'first_verified_set',
  'first_cold_checkin',
  'four_week_streak',
  'comeback',
] as const
export type BadgeId = (typeof BADGES)[number]

export const seasonRecap = (s: SummaryInput) => {
  const d = dayRules(s)
  const days = d.range(d.start, s.today)
  const finished = (date: string) => d.outcome(date) === 'completed' || d.outcome(date) === 'missed'

  const sessions = s.sessions
    .filter((x) => x.date >= d.start && x.date <= s.today && x.status !== 'skipped')
    .sort((a, b) => a.date.localeCompare(b.date))
  const sets = sessions.flatMap((x) => x.sets)
  const best = sets.reduce<(typeof sets)[number] | undefined>(
    (b, x) => (!b || x.reps > b.reps ? x : b),
    undefined,
  )
  const confirmed = s.checkIns
    .filter((c) => c.confirmed && c.localDate >= d.start && c.localDate <= s.today)
    .sort((a, b) => a.localDate.localeCompare(b.localDate))
  const coldest = confirmed.reduce<(typeof confirmed)[number] | undefined>(
    (b, c) =>
      c.feelsLikeC !== undefined && (b === undefined || c.feelsLikeC < b.feelsLikeC!) ? c : b,
    undefined,
  )

  // Streaks and comeback walk the finished planned days in order (same rule as computeStreak).
  let run = 0
  let bestStreak = 0
  let comeback: string | undefined
  let lastWasMiss = false
  for (const date of days.filter((x) => d.plannedOn(x) && finished(x))) {
    const done = d.completedOn(date)
    run = done ? run + 1 : 0
    bestStreak = Math.max(bestStreak, run)
    if (done && lastWasMiss) comeback ??= date
    lastWasMiss = !done
  }
  const planned = days.filter((x) => d.plannedOn(x) && finished(x))
  const completedPlanned = planned.filter((x) => d.completedOn(x)).length

  // Four finished Mon–Sun weeks in a row, each with ≥1 planned day and no missed one.
  let weeksInRow = 0
  let fourWeeks: string | undefined
  for (
    let mon = weekStart(d.start);
    addDays(mon, 6) < s.today && !fourWeeks;
    mon = addDays(mon, 7)
  ) {
    const week = d.range(mon, addDays(mon, 6)).filter((x) => d.plannedOn(x))
    const clean = week.length > 0 && week.every((x) => d.completedOn(x))
    weeksInRow = clean ? weeksInRow + 1 : 0
    if (weeksInRow === STREAK_WEEKS) fourWeeks = addDays(mon, 6)
  }

  const earned: Record<BadgeId, string | undefined> = {
    first_session: sessions[0]?.date,
    first_verified_set: sessions.find((x) => x.sets.some((v) => v.verified))?.date,
    first_cold_checkin: confirmed.find(
      (c) => c.feelsLikeC !== undefined && c.feelsLikeC < COLD_BELOW_C,
    )?.localDate,
    four_week_streak: fourWeeks,
    comeback,
  }

  return {
    seasonStart: d.start,
    today: s.today,
    days: days.length,
    sessions: sessions.length,
    minutes: Math.round(sessions.reduce((n, x) => n + x.durationSec, 0) / 60),
    plannedDays: planned.length,
    completedPlannedDays: completedPlanned,
    consistencyPct: planned.length
      ? Math.round((completedPlanned / planned.length) * 1000) / 10
      : null,
    bestStreak,
    currentStreak: run,
    reps: sets.reduce((n, x) => n + x.reps, 0),
    verifiedSets: sets.filter((x) => x.verified).length,
    bestSet: best ? { exercise: best.exercise, reps: best.reps } : null,
    checkIns: confirmed.length,
    determinationPoints: confirmed.reduce((n, c) => n + c.points, 0),
    coldestCheckIn:
      coldest?.feelsLikeC !== undefined
        ? { date: coldest.localDate, feelsLikeC: coldest.feelsLikeC }
        : null,
    badges: BADGES.map((id) => ({ id, earnedOn: earned[id] ?? null })),
  }
}

export type SeasonRecap = ReturnType<typeof seasonRecap>
