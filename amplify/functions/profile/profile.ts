// Route group: GET/PUT /profile, PUT /goals. (PUT /gym and DELETE /me join on Day 2/4.)
import {
  GoalInput,
  GYM_RADIUS_M,
  GymInput,
  ProfileInput,
  type Goal,
  type Profile,
} from '../../../shared/types'
import { MAX_ACCURACY_M } from '../../../shared/rules/checkin'
import { localDate } from '../../../shared/rules/dates'
import {
  HttpError,
  json,
  noContent,
  notFound,
  parseBody,
  profileRequired,
  router,
} from '../_lib/http'
import { refreshMemberStats } from '../_lib/summary'
import type { ProfileRepo } from '../_lib/repos'

const profileView = (p: Profile) => ({
  name: p.name,
  trainingDays: p.trainingDays,
  timezone: p.timezone,
  locationConsent: p.locationConsent,
  faceConsent: p.faceConsent,
  gymSaved: p.gymLat !== undefined && p.gymLng !== undefined,
  gymRadiusM: p.gymRadiusM,
  faceEnrolled: p.faceId !== undefined,
  createdAt: p.createdAt,
})

const goalView = (g: Goal) => ({
  effectiveFrom: g.effectiveFrom,
  weeklyGoal: g.weeklyGoal,
  dailyGoal: g.dailyGoal,
  trainingDays: g.trainingDays,
})

export interface ProfileFaces {
  deleteFace(faceId: string): Promise<void>
}

export const makeProfileHandler = (
  repo: ProfileRepo,
  now: () => Date = () => new Date(),
  faces: ProfileFaces = { deleteFace: async () => {} },
) =>
  router({
    'GET /profile': async ({ userId }) => {
      const profile = await repo.getProfile(userId)
      if (!profile) throw notFound()
      const goal = await repo.getActiveGoal(userId, localDate(profile.timezone, now()))
      return json(200, { profile: profileView(profile), goal: goal ? goalView(goal) : null })
    },

    'PUT /profile': async ({ userId, event }) => {
      const input = parseBody(event, ProfileInput)
      const existing = await repo.getProfile(userId)
      const merged: Profile = {
        ...existing,
        ...input,
        userId,
        gymRadiusM: existing?.gymRadiusM ?? GYM_RADIUS_M,
        createdAt: existing?.createdAt ?? now().toISOString(),
      }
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
      return json(200, { profile: profileView(merged) })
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

    'PUT /goals': async ({ userId, event }) => {
      const input = parseBody(event, GoalInput)
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      const goal: Goal = { userId, effectiveFrom: localDate(profile.timezone, now()), ...input }
      await repo.addGoal(goal)
      await refreshMemberStats(repo, userId, now())
      return json(200, { goal: goalView(goal) })
    },
  })
