// Route group: GET /insights, GET /recap, POST /suggestions/{id}/response. All values are rule outputs (spec §6), not AI.
import { SuggestionResponseInput, type Suggestion } from '../../../shared/types'
import { pickSuggestion } from '../../../shared/rules/suggestion'
import { HttpError, json, notFound, parseBody, profileRequired, router } from '../_lib/http'
import type { InsightsRepo } from '../_lib/repos'
import { loadRecap, loadSummary, refreshMemberStats } from '../_lib/summary'

const suggestionView = ({ userId: _owner, ...rest }: Suggestion) => rest

export const makeInsightsHandler = (
  repo: InsightsRepo,
  newId: (localDate: string) => string,
  now: () => Date = () => new Date(),
) =>
  router({
    'GET /insights': async ({ userId }) => {
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      const s = await loadSummary(repo, profile, now())

      // One suggestion per day: today's (answered or not) is returned as-is.
      let suggestion = await repo.getLatestSuggestion(userId)
      if (suggestion?.userId !== userId || suggestion.date !== s.today) {
        const pick = pickSuggestion(s.suggestionInput)
        suggestion = pick
          ? {
              suggestionId: newId(s.today),
              userId,
              date: s.today,
              type: pick.type,
              riskLevel: s.risk.level,
              reasons: pick.reasons,
              response: 'pending',
              ...(pick.proposedGoal && { proposedWeeklyGoal: pick.proposedGoal.weeklyGoal }),
              ...(pick.weekday !== undefined && { weekday: pick.weekday }),
            }
          : undefined
        if (suggestion) await repo.putSuggestion(suggestion)
      }

      return json(200, {
        risk: { level: s.risk.level, reasons: s.risk.reasons, ...s.risk.stats },
        suggestion: suggestion ? suggestionView(suggestion) : null,
        streak: s.streak,
        consistencyPct: s.consistencyPct,
        week: s.week,
        determination: s.determination,
        progress: s.progress,
      })
    },

    'GET /recap': async ({ userId }) => {
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      return json(200, await loadRecap(repo, profile, now()))
    },

    'POST /suggestions/{id}/response': async ({ userId, event }) => {
      const { response } = parseBody(event, SuggestionResponseInput)
      const id = event.pathParameters?.id
      if (!id) throw notFound()
      const result = await repo.respondToSuggestion(userId, id, response)
      if (result.status === 'not_found') throw notFound()
      if (result.status === 'already_answered')
        throw new HttpError(409, 'already_answered', 'This suggestion was already answered')

      const sg = result.suggestion
      let goal = null
      if (response === 'accepted' && sg.type === 'lower_target' && sg.proposedWeeklyGoal) {
        const profile = await repo.getProfile(userId)
        if (!profile) throw profileRequired()
        const { today, goalToday } = await loadSummary(repo, profile, now())
        const trainingDays = goalToday?.trainingDays ?? profile.trainingDays
        const next = {
          userId,
          effectiveFrom: today,
          weeklyGoal: Math.min(sg.proposedWeeklyGoal, trainingDays.length),
          dailyGoal: goalToday?.dailyGoal ?? 1,
          trainingDays,
          // §6.9 exception: starts today, keeps today's plan; a pending plan for next Monday is left alone.
          ...(goalToday?.plan && { plan: goalToday.plan }),
        }
        await repo.addGoal(next) // append-only: past weeks keep their old goal
        await refreshMemberStats(repo, userId, now())
        const { userId: _owner, ...view } = next
        goal = view
      }
      return json(200, { suggestion: suggestionView(sg), goal })
    },
  })
