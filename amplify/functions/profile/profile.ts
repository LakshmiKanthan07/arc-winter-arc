// Route group: GET/PUT /profile, PUT /goals, DELETE /goals/pending, PUT /gym, DELETE /me, weight log.
import { z } from 'zod'
import {
  BirthYear,
  FitnessLevel,
  GoalInput,
  GYM_RADIUS_M,
  GymInput,
  HeightCm,
  LocalDate,
  plannedSets,
  ProfileInput,
  WeightInput,
  WeightKg,
  type Goal,
  type Profile,
} from '../../../shared/types'
import { bmi, bmiApplies, WEIGHT_LOG_DAYS } from '../../../shared/rules/body'
import { MAX_ACCURACY_M } from '../../../shared/rules/checkin'
import { addDays, daysBetween, localDate, nextMonday } from '../../../shared/rules/dates'
import {
  HttpError,
  json,
  noContent,
  notFound,
  parseBody,
  profileRequired,
  router,
  validate,
} from '../_lib/http'
import { refreshMemberStats } from '../_lib/summary'
import type { ProfileRepo } from '../_lib/repos'

/** §6.8 body fields: omitted keeps the stored value, null clears it. */
const BODY_FIELDS = ['heightCm', 'weightKg', 'birthYear', 'fitnessLevel'] as const
const ProfileBody = ProfileInput.extend({
  heightCm: HeightCm.nullable().optional(),
  weightKg: WeightKg.nullable().optional(),
  birthYear: BirthYear.nullable().optional(),
  fitnessLevel: FitnessLevel.nullable().optional(),
})
const WeightBody = WeightInput.pick({ weightKg: true })
const WeightsQuery = z.strictObject({ from: LocalDate.optional(), to: LocalDate.optional() })

const weightView = (w: { localDate: string; weightKg: number }) => ({
  date: w.localDate,
  weightKg: w.weightKg,
})

const profileView = (p: Profile, today: string) => ({
  name: p.name,
  trainingDays: p.trainingDays,
  timezone: p.timezone,
  locationConsent: p.locationConsent,
  faceConsent: p.faceConsent,
  gymSaved: p.gymLat !== undefined && p.gymLng !== undefined,
  gymRadiusM: p.gymRadiusM,
  faceEnrolled: p.faceId !== undefined,
  createdAt: p.createdAt,
  heightCm: p.heightCm ?? null,
  weightKg: p.weightKg ?? null,
  birthYear: p.birthYear ?? null,
  fitnessLevel: p.fitnessLevel ?? null,
  bmi:
    p.heightCm !== undefined && p.weightKg !== undefined && bmiApplies(p.birthYear, today)
      ? bmi(p.heightCm, p.weightKg)
      : null,
})

const goalView = (g: Goal) => ({
  effectiveFrom: g.effectiveFrom,
  weeklyGoal: g.weeklyGoal,
  dailyGoal: g.dailyGoal,
  trainingDays: g.trainingDays,
  plan: g.plan ?? null,
})

export interface ProfileFaces {
  deleteFace(faceId: string): Promise<void>
}

export const makeProfileHandler = (
  repo: ProfileRepo,
  now: () => Date = () => new Date(),
  faces: ProfileFaces = { deleteFace: async () => {} },
) => {
  const goals = async (userId: string, today: string) => {
    const [current, pending] = await Promise.all([
      repo.getActiveGoal(userId, today),
      repo.getPendingGoal(userId, today),
    ])
    return {
      currentGoal: current?.userId === userId ? goalView(current) : null,
      pendingGoal: pending?.userId === userId ? goalView(pending) : null,
    }
  }
  return router({
    'GET /profile': async ({ userId }) => {
      const profile = await repo.getProfile(userId)
      if (!profile) throw notFound()
      const today = localDate(profile.timezone, now())
      return json(200, { profile: profileView(profile, today), ...(await goals(userId, today)) })
    },

    'PUT /profile': async ({ userId, event }) => {
      const input = parseBody(event, ProfileBody)
      const existing = await repo.getProfile(userId)
      const merged = {
        ...existing,
        ...input,
        userId,
        gymRadiusM: existing?.gymRadiusM ?? GYM_RADIUS_M,
        createdAt: existing?.createdAt ?? now().toISOString(),
      } as Profile
      // null clears a body field (saving weightKg here never adds a weight-log entry).
      for (const k of BODY_FIELDS) if (input[k] === null) delete merged[k]
      // Withdrawing consent removes what it covered: location → the gym, face → the enrolled face.
      if (!input.locationConsent) {
        delete merged.gymLat
        delete merged.gymLng
      }
      if (!input.faceConsent && merged.faceId) {
        await faces.deleteFace(merged.faceId)
        delete merged.faceId
      }
      await repo.putProfile(merged)
      await refreshMemberStats(repo, userId, now()) // training days or timezone change the numbers
      return json(200, { profile: profileView(merged, localDate(merged.timezone, now())) })
    },

    'PUT /gym': async ({ userId, event }) => {
      const input = parseBody(event, GymInput)
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      if (!profile.locationConsent)
        throw new HttpError(403, 'consent_required', 'Location consent is off')
      if (input.accuracyM >= MAX_ACCURACY_M)
        throw new HttpError(
          422,
          'low_accuracy',
          'Location is not accurate enough; try again outdoors',
        )
      await repo.putProfile({
        ...profile,
        gymLat: input.lat,
        gymLng: input.lng,
        gymRadiusM: GYM_RADIUS_M,
      })
      return json(200, { gymSaved: true, gymRadiusM: GYM_RADIUS_M })
    },

    // F17: face first (so a Rekognition failure leaves the records for a retry), then every record.
    'DELETE /me': async ({ userId }) => {
      const profile = await repo.getProfile(userId)
      if (profile?.faceId) await faces.deleteFace(profile.faceId)
      await repo.deleteAllForUser(userId)
      return noContent()
    },

    // ---- weight log (§6.8): own data only, at most one entry per local date ----
    'GET /weights': async ({ userId, event }) => {
      const query = validate(WeightsQuery, event.queryStringParameters ?? {})
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      const to = query.to ?? localDate(profile.timezone, now())
      const from = query.from ?? addDays(to, -WEIGHT_LOG_DAYS)
      if (daysBetween(from, to) < 0)
        throw new HttpError(400, 'validation_failed', 'from: must be on or before to')
      const weights = await repo.listWeights(userId, { from, to })
      return json(200, {
        weights: weights
          .filter((w) => w.userId === userId)
          .sort((a, b) => a.localDate.localeCompare(b.localDate))
          .map(weightView),
      })
    },

    'PUT /weights/{date}': async ({ userId, event }) => {
      const date = validate(LocalDate, event.pathParameters?.date)
      const { weightKg } = parseBody(event, WeightBody)
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      const today = localDate(profile.timezone, now())
      if (date > today || date < addDays(today, -WEIGHT_LOG_DAYS))
        throw new HttpError(
          400,
          'date_out_of_range',
          `date: weigh-ins can be logged for today or up to ${WEIGHT_LOG_DAYS} days back`,
        )
      const entry = { userId, localDate: date, weightKg, createdAt: now().toISOString() }
      await repo.putWeight(entry)
      return json(200, { weight: weightView(entry) })
    },

    'DELETE /weights/{date}': async ({ userId, event }) => {
      const date = validate(LocalDate, event.pathParameters?.date)
      await repo.deleteWeight(userId, date)
      return noContent()
    },

    // §6.9: the first plan starts today; any later change starts next Monday and replaces a pending one.
    'PUT /goals': async ({ userId, event }) => {
      const { plan, dailyGoal, ...input } = parseBody(event, GoalInput)
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      const today = localDate(profile.timezone, now())
      // "First" = no goal before today, so re-saving the onboarding plan the same day still replaces it.
      const started = await repo.getActiveGoal(userId, addDays(today, -1))
      const goal: Goal = {
        userId,
        effectiveFrom: started ? nextMonday(today) : today,
        ...input,
        // The schema guarantees plan or dailyGoal; with a plan, the server derives dailyGoal.
        dailyGoal: plan ? plannedSets(plan) : dailyGoal!,
        ...(plan && { plan }),
      }
      if (started) await repo.putPendingGoal(goal, today)
      else {
        await repo.addGoal(goal)
        await refreshMemberStats(repo, userId, now())
      }
      return json(200, await goals(userId, today))
    },

    'DELETE /goals/pending': async ({ userId }) => {
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      await repo.deletePendingGoal(userId, localDate(profile.timezone, now()))
      return noContent()
    },
  })
}
