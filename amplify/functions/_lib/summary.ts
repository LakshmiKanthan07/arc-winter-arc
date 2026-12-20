// Loads one user's records and runs the pure summary. Shared by insights and the leaderboard.
import type { MemberStats, Profile } from '../../../shared/types'
import { addDays, localDate, weekStart } from '../../../shared/rules/dates'
import { summarise } from '../../../shared/rules/insights'
import { SEASON_MAX_DAYS, seasonRecap } from '../../../shared/rules/recap'
import type { StatsRepo, SummaryRepo } from './repos'

/** 6 progress weeks (Mon-aligned) + the 21-day move-day lookback fit in 48 days. */
const LOOKBACK_DAYS = 48

export const loadSummary = async (
  repo: SummaryRepo,
  profile: Profile,
  now: Date,
  /** Leaderboard: only sessions with a camera-verified set count (§6.7). Home counts all. */
  verifiedOnly = false,
) => {
  const today = localDate(profile.timezone, now)
  const [goals, sessions, checkIns] = await Promise.all([
    repo.listGoals(profile.userId),
    repo.listSessions(profile.userId, { from: addDays(today, -LOOKBACK_DAYS), to: today }),
    repo.listCheckIns(profile.userId, { from: weekStart(today), to: today }),
  ])
  const own = <T extends { userId: string }>(xs: T[]) =>
    xs.filter((x) => x.userId === profile.userId)
  return {
    today,
    ...summarise({
      today,
      startDate: localDate(profile.timezone, new Date(profile.createdAt)),
      goals: own(goals),
      fallbackTrainingDays: profile.trainingDays,
      sessions: own(sessions).filter((x) => !verifiedOnly || x.sets.some((set) => set.verified)),
      checkIns: own(checkIns),
    }),
  }
}

/** The user's own Winter Arc recap: from their first day (at most SEASON_MAX_DAYS back) to today. */
export const loadRecap = async (repo: SummaryRepo, profile: Profile, now: Date) => {
  const today = localDate(profile.timezone, now)
  const from = addDays(today, -(SEASON_MAX_DAYS - 1))
  const created = localDate(profile.timezone, new Date(profile.createdAt))
  const [goals, sessions, checkIns] = await Promise.all([
    repo.listGoals(profile.userId),
    repo.listSessions(profile.userId, { from, to: today }),
    repo.listCheckIns(profile.userId, { from, to: today }),
  ])
  const own = <T extends { userId: string }>(xs: T[]) =>
    xs.filter((x) => x.userId === profile.userId)
  return seasonRecap({
    today,
    // Days before the loaded window must not count as misses.
    startDate: created > from ? created : from,
    goals: own(goals),
    fallbackTrainingDays: profile.trainingDays,
    sessions: own(sessions),
    checkIns: own(checkIns),
  })
}

/** The only numbers a group may see about a member. */
export const memberStats = async (
  repo: SummaryRepo,
  profile: Profile,
  now: Date,
): Promise<MemberStats> => {
  const s = await loadSummary(repo, profile, now, true)
  return {
    streak: s.streak,
    consistencyPct: s.consistencyPct,
    // Only check-ins with a camera-verified set that day count here.
    determinationScore: s.determination.weekVerifiedPoints,
    computedOn: s.today,
    timezone: profile.timezone,
  }
}

/** Best-effort after a write: a failure here never fails the user's save; the leaderboard recomputes stale stats. */
export const refreshMemberStats = async (repo: StatsRepo, userId: string, now: Date) => {
  try {
    const profile = await repo.getProfile(userId)
    if (profile) await repo.updateMemberStats(userId, await memberStats(repo, profile, now))
  } catch (err) {
    console.error('stats_refresh_error', { name: err instanceof Error ? err.name : 'unknown' })
  }
}
