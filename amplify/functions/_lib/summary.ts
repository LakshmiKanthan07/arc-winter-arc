// Loads one user's records and runs the pure summary. Shared by insights and the leaderboard.
import type { Profile } from '../../../shared/types'
import { addDays, localDate, weekStart } from '../../../shared/rules/dates'
import { summarise } from '../../../shared/rules/insights'
import type { SummaryRepo } from './repos'

/** 6 progress weeks (Mon-aligned) + the 21-day move-day lookback fit in 48 days. */
const LOOKBACK_DAYS = 48

export const loadSummary = async (repo: SummaryRepo, profile: Profile, now: Date) => {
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
      sessions: own(sessions),
      checkIns: own(checkIns),
    }),
  }
}
