// Sample data for the mock adapter (labelled sample in the UI).
// shortcut: hand-rolled until data-dynamo's buildDemoData() reaches main; swap it in then.
import type { SeasonRecap } from '../../shared/rules/recap'
import type {
  CheckIn,
  GroupSummary,
  Insights,
  Leaderboard,
  LeaderboardMetric,
  Session,
} from './types'

const iso = (d: Date) => d.toLocaleDateString('en-CA')

/** Demo user slipping from 4 sessions a week to 1. */
export function sampleInsights(): Insights {
  const reasons = [
    'Only 1 of 8 planned sessions done in the last 14 days',
    '3 planned sessions missed in a row',
  ]
  return {
    risk: {
      level: 'high',
      reasons,
      completionPct: 12.5,
      plannedDays: 8,
      completedDays: 1,
      missedInARow: 3,
    },
    suggestion: {
      suggestionId: 'sample-1',
      type: 'lower_target',
      riskLevel: 'high',
      reasons,
      response: 'pending',
      date: '2026-12-17',
      proposedWeeklyGoal: 2,
    },
    streak: 0,
    consistencyPct: 12.5,
    determination: { weekPoints: 25, weekVerifiedPoints: 0, weeklyCap: 4, checkInsCounted: 1 },
    progress: [
      {
        weekStart: '2026-11-09',
        plannedDays: 4,
        completedDays: 4,
        reps: 240,
        bestSet: { exercise: 'squat', reps: 20 },
      },
      {
        weekStart: '2026-11-16',
        plannedDays: 4,
        completedDays: 4,
        reps: 252,
        bestSet: { exercise: 'squat', reps: 21 },
      },
      {
        weekStart: '2026-11-23',
        plannedDays: 4,
        completedDays: 3,
        reps: 198,
        bestSet: { exercise: 'pushup', reps: 18 },
      },
      {
        weekStart: '2026-11-30',
        plannedDays: 4,
        completedDays: 4,
        reps: 260,
        bestSet: { exercise: 'squat', reps: 22 },
      },
      {
        weekStart: '2026-12-07',
        plannedDays: 4,
        completedDays: 2,
        reps: 120,
        bestSet: { exercise: 'squat', reps: 18 },
      },
      {
        weekStart: '2026-12-14',
        plannedDays: 4,
        completedDays: 1,
        reps: 45,
        bestSet: { exercise: 'curl', reps: 14 },
      },
    ],
    week: [
      { date: '2026-12-14', outcome: 'missed' },
      { date: '2026-12-15', outcome: 'rest' },
      { date: '2026-12-16', outcome: 'completed' },
      { date: '2026-12-17', outcome: 'pending' },
      { date: '2026-12-18', outcome: 'rest' },
      { date: '2026-12-19', outcome: 'pending' },
      { date: '2026-12-20', outcome: 'rest' },
    ],
  }
}

/** Six weeks of history: four sessions a week, then one in the latest week. */
export function sampleSessions(today = new Date()): Session[] {
  const out: Session[] = []
  for (let back = 41; back >= 1; back--) {
    const d = new Date(today)
    d.setDate(d.getDate() - back)
    const dow = d.getDay()
    const recent = back <= 7
    if (![1, 3, 5, 6].includes(dow) || (recent && dow !== 3)) continue
    const sessionId = `sample-${back}`
    const reps = 10 + ((41 - back) % 9)
    out.push({
      sessionId,
      date: iso(d),
      status: back % 5 === 0 ? 'shorter' : 'done',
      energy: recent ? 2 : 4,
      motivation: recent ? 2 : 4,
      sleep: recent ? 5.5 : 7.5,
      durationSec: 2400,
      method: 'camera',
      livenessPassed: true,
      sets: (['squat', 'pushup', 'curl'] as const).map((exercise, i) => ({
        setId: `${sessionId}-${i}`,
        sessionId,
        exercise,
        reps: reps + i * 2,
        durationSec: 45,
        restSec: 90,
        corrected: false,
        method: 'camera' as const,
        verified: true,
      })),
    })
  }
  return out.reverse()
}

export function sampleCheckIn(): CheckIn {
  return {
    checkInId: 'sample-checkin',
    timestamp: new Date().toISOString(),
    date: iso(new Date()),
    distanceM: 31,
    accuracyM: 22,
    confirmed: true,
    notConfirmedReason: null,
    weather: { status: 'ok', feelsLikeC: 4, rain: false },
    points: 30,
    breakdown: { base: 10, cold: 15, early: 5, rain: 0, cappedOut: false },
  }
}

export function sampleLeaderboard(g: GroupSummary, metric: LeaderboardMetric): Leaderboard {
  const rows = [
    {
      displayName: g.myDisplayName ?? 'You',
      streak: 1,
      consistencyPct: 12.5,
      determinationScore: 0,
      isMe: true,
    },
    {
      displayName: 'Kabir (sample)',
      streak: 6,
      consistencyPct: 92.9,
      determinationScore: 75,
      isMe: false,
    },
    {
      displayName: 'Meera (sample)',
      streak: 4,
      consistencyPct: 78.6,
      determinationScore: 50,
      isMe: false,
    },
    {
      displayName: 'Dev (sample)',
      streak: 2,
      consistencyPct: 64.3,
      determinationScore: 35,
      isMe: false,
    },
  ]
  const key = {
    streak: 'streak',
    consistency: 'consistencyPct',
    determination: 'determinationScore',
  } as const
  const sorted = rows.sort((a, b) => b[key[metric]] - a[key[metric]])
  return {
    group: { groupId: g.groupId, name: g.name, memberCount: rows.length },
    metric,
    entries: sorted.map((r, i) => ({ ...r, rank: i + 1 })),
  }
}

/** Mock GET /recap: a sample season (the contract's example, with some sets and check-ins). */
export function sampleRecap(): SeasonRecap {
  return {
    seasonStart: '2026-10-01',
    today: '2026-12-17',
    days: 78,
    sessions: 37,
    minutes: 1480,
    plannedDays: 44,
    completedPlannedDays: 37,
    consistencyPct: 84.1,
    bestStreak: 12,
    currentStreak: 4,
    reps: 2140,
    verifiedSets: 18,
    bestSet: { exercise: 'squat', reps: 25 },
    checkIns: 21,
    determinationPoints: 46,
    coldestCheckIn: { date: '2026-12-09', feelsLikeC: 4 },
    badges: [
      { id: 'first_session', earnedOn: '2026-10-01' },
      { id: 'first_verified_set', earnedOn: '2026-10-14' },
      { id: 'first_cold_checkin', earnedOn: '2026-11-20' },
      { id: 'four_week_streak', earnedOn: null },
      { id: 'comeback', earnedOn: '2026-12-08' },
    ],
  }
}
