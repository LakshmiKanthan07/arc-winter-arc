// Route group: POST /checkins. Coordinates are used, then discarded: only distance + result are stored.
import { CheckInInput, type CheckIn } from '../../../shared/types'
import { evaluateCheckIn, haversineM } from '../../../shared/rules/checkin'
import { localDate, localHour, weekStart } from '../../../shared/rules/dates'
import {
  determinationPoints,
  type ScoreBreakdown,
  type ScoreOptions,
} from '../../../shared/rules/score'
import { HttpError, json, parseBody, profileRequired, router } from '../_lib/http'
import { refreshMemberStats } from '../_lib/summary'
import type { CheckInRepo } from '../_lib/repos'
import { fetchWeather, type Weather } from '../_lib/weather'

export interface CheckInDeps {
  repo: CheckInRepo
  newId: (localDate: string) => string
  weather?: (lat: number, lng: number) => Promise<Weather>
  now?: () => Date
  score?: ScoreOptions
}

type WeatherStatus = 'ok' | 'unknown' | 'skipped'

const view = (c: CheckIn, weatherStatus: WeatherStatus, breakdown: ScoreBreakdown | null) => ({
  checkInId: c.checkInId,
  timestamp: c.timestamp,
  date: c.localDate,
  distanceM: c.distanceM,
  accuracyM: c.accuracyM,
  confirmed: c.confirmed,
  notConfirmedReason: c.notConfirmedReason ?? null,
  weather: { status: weatherStatus, feelsLikeC: c.feelsLikeC ?? null, rain: c.rain ?? null },
  points: c.points,
  breakdown,
})

export const makeCheckInsHandler = ({
  repo,
  newId,
  weather = fetchWeather,
  now = () => new Date(),
  score,
}: CheckInDeps) =>
  router({
    'POST /checkins': async ({ userId, event }) => {
      const input = parseBody(event, CheckInInput)
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      if (!profile.locationConsent)
        throw new HttpError(403, 'consent_required', 'Location consent is off')
      if (profile.gymLat === undefined || profile.gymLng === undefined)
        throw new HttpError(409, 'gym_not_set', 'Save your gym first')
      const gym = { lat: profile.gymLat, lng: profile.gymLng }

      const at = now()
      const date = localDate(profile.timezone, at)
      const exactM = haversineM(gym, { lat: input.lat, lng: input.lng })
      const week = await repo.listCheckIns(userId, { from: weekStart(date), to: date })
      const confirmedThisWeek = week.filter((c) => c.confirmed)
      const result = evaluateCheckIn({
        distanceM: exactM,
        accuracyM: input.accuracyM,
        alreadyCheckedInToday: confirmedThisWeek.some((c) => c.localDate === date),
        radiusM: profile.gymRadiusM,
      })

      const base = {
        checkInId: newId(date),
        userId,
        timestamp: at.toISOString(),
        localDate: date,
        distanceM: Math.round(exactM),
        accuracyM: input.accuracyM,
      }
      const rejected = async (reason: NonNullable<CheckIn['notConfirmedReason']>) => {
        const c: CheckIn = { ...base, confirmed: false, notConfirmedReason: reason, points: 0 }
        await repo.putCheckIn(c)
        return json(201, { checkIn: view(c, 'skipped', null) })
      }
      if (!result.confirmed) return rejected(result.reason ?? 'outside_radius')

      const goal = await repo.getActiveGoal(userId, date)
      const w = await weather(gym.lat, gym.lng)
      const s = determinationPoints(
        {
          feelsLikeC: w.ok ? w.feelsLikeC : null,
          rain: w.ok ? w.rain : null,
          weatherOk: w.ok,
          localHour: localHour(profile.timezone, at),
          confirmedThisWeekBefore: confirmedThisWeek.length,
          weeklyGoal: goal?.weeklyGoal ?? profile.trainingDays.length,
        },
        score,
      )
      const c: CheckIn = {
        ...base,
        confirmed: true,
        ...(w.ok && { feelsLikeC: w.feelsLikeC, rain: w.rain }),
        points: s.points,
      }
      // The repository's transaction is the real one-per-day guard (two taps racing).
      if ((await repo.putCheckIn(c)) === 'already_checked_in_today')
        return rejected('already_checked_in_today')
      await refreshMemberStats(repo, userId, now())
      return json(201, { checkIn: view(c, w.ok ? 'ok' : 'unknown', s.breakdown) })
    },
  })
