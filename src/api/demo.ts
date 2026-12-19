// Demo adapter (spec §14) on arc-data's sample dataset. Insights, points and the leaderboard come
// from shared/rules, computed live, so the presenter's actions move the numbers like the real backend.
// Face checks, liveness and set verification reuse the mock adapter. Everything here is sample data.
import {
  buildDemoData,
  DEMO_GROUP_ID,
  DEMO_INVITE_CODE,
  DEMO_TIMEZONE,
  DEMO_USER_ID,
  demoSummary,
  type DemoData,
} from '../../shared/demo-data'
import { addDays, localDate, weekStart } from '../../shared/rules/dates'
import { SEASON_MAX_DAYS, seasonRecap } from '../../shared/rules/recap'
import { determinationPoints } from '../../shared/rules/score'
import { pickSuggestion } from '../../shared/rules/suggestion'
import type { Suggestion as StoredSuggestion } from '../../shared/types'
import { ApiError, mockClient, type ApiClient } from './client'
import type { GroupSummary, Insights, LeaderboardEntry, Plan } from './types'

/** The demo check-in is the §14 cold morning: 06:45, feels like 8 °C (from the dataset). */
const DEMO_CHECKIN = { hour: 6, minute: 45, feelsLikeC: 8 }

const strip = <T extends { userId: string }>({ userId: _u, ...rest }: T) => rest

export function demoClient(
  opts: {
    delayMs?: number
    faceMismatch?: () => boolean
    /** Local date in the demo timezone; injectable for tests. */
    today?: () => string
    /** Tests only: a prepared dataset instead of buildDemoData(today). */
    data?: DemoData
  } = {},
): ApiClient {
  const today = opts.today ?? (() => localDate(DEMO_TIMEZONE))
  const data = opts.data ?? buildDemoData(today())
  const me = data.profiles.find((p) => p.userId === DEMO_USER_ID)!
  /** §6.9: Arjun's plan in effect today, from shared demo data. */
  function demoPlan(): Plan | null {
    const g = demoSummary(data, DEMO_USER_ID, today()).goalToday
    return g?.plan
      ? {
          weeklyGoal: g.weeklyGoal,
          trainingDays: g.trainingDays,
          plan: g.plan,
          effectiveFrom: g.effectiveFrom,
        }
      : null
  }
  const base = mockClient({
    delayMs: opts.delayMs,
    faceMismatch: opts.faceMismatch,
    demoName: me.name,
    plan: demoPlan(),
    body: {
      heightCm: me.heightCm ?? null,
      weightKg: me.weightKg ?? null,
      birthYear: me.birthYear ?? null,
      fitnessLevel: me.fitnessLevel ?? null,
    },
    weights: data.weights
      .filter((w) => w.userId === DEMO_USER_ID)
      .map((w) => ({ date: w.localDate, weightKg: w.weightKg })),
  })
  const wait = () => new Promise<void>((r) => setTimeout(r, opts.delayMs ?? 300))
  let suggestion: StoredSuggestion | null | undefined // undefined = not picked yet today
  let inGroup = true
  const groupView = (): GroupSummary => ({
    groupId: DEMO_GROUP_ID,
    name: data.group.name,
    inviteCode: DEMO_INVITE_CODE,
    memberCount: data.group.memberCount,
    myDisplayName: me.name,
  })

  return {
    ...base,
    async getProfile() {
      const p = await base.getProfile()
      // An accepted lower target starts the same day (§6.2/§6.9), so reflect the goal in effect.
      const g = demoSummary(data, DEMO_USER_ID, today()).goalToday
      return {
        ...p,
        trainingDays: me.trainingDays,
        createdAt: me.createdAt,
        currentGoal:
          p.currentGoal && g ? { ...p.currentGoal, weeklyGoal: g.weeklyGoal } : p.currentGoal,
      }
    },
    async getSessions() {
      await wait()
      return data.sessions
        .filter((s) => s.userId === DEMO_USER_ID)
        .sort((a, b) => b.date.localeCompare(a.date))
        .map(strip)
    },
    async postSession(b) {
      // The mock appends and verifies (shared decideSetVerification); keep the dataset in step.
      const s = await base.postSession(b)
      data.sessions = [
        ...data.sessions.filter((x) => !(x.userId === DEMO_USER_ID && x.date === b.date)),
        { ...s, userId: DEMO_USER_ID },
      ]
      return s
    },
    async getInsights(): Promise<Insights> {
      await wait()
      const day = today()
      const s = demoSummary(data, DEMO_USER_ID, day)
      if (suggestion === undefined || (suggestion && suggestion.date !== day)) {
        const pick = pickSuggestion(s.suggestionInput)
        suggestion = pick && {
          suggestionId: `sample-suggestion-${day}`,
          userId: DEMO_USER_ID,
          date: day,
          type: pick.type,
          riskLevel: s.risk.level,
          reasons: pick.reasons,
          response: 'pending',
          ...(pick.proposedGoal && { proposedWeeklyGoal: pick.proposedGoal.weeklyGoal }),
          ...(pick.weekday !== undefined && { weekday: pick.weekday }),
        }
      }
      return {
        risk: { level: s.risk.level, reasons: s.risk.reasons, ...s.risk.stats },
        suggestion: suggestion ? strip(suggestion) : null,
        streak: s.streak,
        consistencyPct: s.consistencyPct,
        week: s.week,
        determination: s.determination,
        progress: s.progress,
      }
    },
    async getRecap() {
      // Same input shape as summarise (demoSummary), over the whole season like GET /recap.
      await wait()
      const day = today()
      const from = addDays(day, -SEASON_MAX_DAYS)
      const own = <T extends { userId: string }>(xs: T[]) =>
        xs.filter((x) => x.userId === DEMO_USER_ID)
      return seasonRecap({
        today: day,
        startDate: me.createdAt.slice(0, 10),
        goals: own(data.goals),
        fallbackTrainingDays: me.trainingDays,
        sessions: own(data.sessions).filter((x) => x.date >= from && x.date <= day),
        checkIns: own(data.checkIns).filter((c) => c.localDate >= from && c.localDate <= day),
      })
    },
    async respondSuggestion(id, response) {
      await wait()
      if (!suggestion || suggestion.suggestionId !== id)
        throw new ApiError(404, 'not_found', 'Not found')
      if (suggestion.response !== 'pending')
        throw new ApiError(409, 'already_answered', 'This suggestion was already answered')
      suggestion = { ...suggestion, response }
      if (response === 'accepted' && suggestion.type === 'lower_target') {
        // Append-only goal history, as the server does: past weeks keep their old goal.
        const day = today()
        const current = demoSummary(data, DEMO_USER_ID, day).goalToday
        const trainingDays = current?.trainingDays ?? me.trainingDays
        data.goals.push({
          userId: DEMO_USER_ID,
          effectiveFrom: day,
          weeklyGoal: Math.min(suggestion.proposedWeeklyGoal ?? 2, trainingDays.length),
          dailyGoal: current?.dailyGoal ?? 1,
          trainingDays,
          ...(current?.plan && { plan: current.plan }), // only the weekly target drops
        })
      }
    },
    async postCheckIn(b) {
      await wait()
      const day = today()
      const mine = data.checkIns.filter((c) => c.userId === DEMO_USER_ID)
      const timestamp = `${day}T0${DEMO_CHECKIN.hour}:${DEMO_CHECKIN.minute}:00.000+05:30`
      const weather = { status: 'ok' as const, feelsLikeC: DEMO_CHECKIN.feelsLikeC, rain: false }
      const common = { checkInId: `${day}_sample-checkin`, timestamp, date: day, weather }
      if (mine.some((c) => c.localDate === day && c.confirmed))
        return {
          ...common,
          distanceM: 35,
          accuracyM: b.accuracyM,
          confirmed: false,
          notConfirmedReason: 'already_checked_in_today',
          points: 0,
          breakdown: { base: 0, cold: 0, early: 0, rain: 0, cappedOut: false },
        }
      const before = mine.filter((c) => c.localDate >= weekStart(day) && c.points > 0).length
      const weeklyGoal = demoSummary(data, DEMO_USER_ID, day).determination.weeklyCap
      const { points, breakdown } = determinationPoints({
        feelsLikeC: DEMO_CHECKIN.feelsLikeC,
        rain: false,
        localHour: DEMO_CHECKIN.hour,
        weatherOk: true,
        confirmedThisWeekBefore: before,
        weeklyGoal,
      })
      data.checkIns.push({
        checkInId: common.checkInId,
        userId: DEMO_USER_ID,
        timestamp,
        localDate: day,
        distanceM: 35,
        accuracyM: b.accuracyM,
        confirmed: true,
        feelsLikeC: DEMO_CHECKIN.feelsLikeC,
        rain: false,
        points,
      })
      return {
        ...common,
        distanceM: 35,
        accuracyM: b.accuracyM,
        confirmed: true,
        notConfirmedReason: null,
        points,
        breakdown,
      }
    },
    async listGroups() {
      const others = await base.listGroups()
      return [
        ...(inGroup ? [groupView()] : []),
        ...others.filter((g) => g.inviteCode !== DEMO_INVITE_CODE),
      ]
    },
    async joinGroup(b) {
      if (b.inviteCode.toUpperCase() !== DEMO_INVITE_CODE) return base.joinGroup(b)
      await wait()
      inGroup = true
      return groupView()
    },
    async leaveGroup(groupId) {
      if (groupId !== DEMO_GROUP_ID) return base.leaveGroup(groupId)
      await wait()
      inGroup = false
    },
    async getLeaderboard(groupId, metric) {
      if (groupId !== DEMO_GROUP_ID) return base.getLeaderboard(groupId, metric)
      await wait()
      if (!inGroup) throw new ApiError(404, 'not_found', 'Group not found')
      const day = today()
      // Same numbers as the backend's memberStats: only sessions with a face-verified set count.
      const rows = data.members.map((m) => {
        const s = demoSummary(data, m.userId, day, true)
        return {
          displayName: m.displayName,
          streak: s.streak,
          consistencyPct: s.consistencyPct,
          determinationScore: s.determination.weekVerifiedPoints,
          isMe: m.userId === DEMO_USER_ID,
        }
      })
      const key = {
        streak: 'streak',
        consistency: 'consistencyPct',
        determination: 'determinationScore',
      } as const
      rows.sort(
        (a, b) => b[key[metric]] - a[key[metric]] || a.displayName.localeCompare(b.displayName),
      )
      return {
        group: { groupId, name: data.group.name, memberCount: data.group.memberCount },
        metric,
        entries: rows.map((r, i): LeaderboardEntry => ({ rank: i + 1, ...r })),
      }
    },
  }
}
