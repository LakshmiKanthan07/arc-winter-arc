// Route group: POST /sessions, GET /sessions.
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  LocalDate,
  SessionInput,
  type FaceCheck,
  type Profile,
  type Session,
  type SetInput,
  type WorkoutSet,
} from '../../../shared/types'
import { addDays, daysBetween, localDate } from '../../../shared/rules/dates'
import { decideSetVerification } from '../../../shared/rules/verification'
import {
  HttpError,
  json,
  notFound,
  parseBody,
  profileRequired,
  router,
  validate,
} from '../_lib/http'
import { refreshMemberStats } from '../_lib/summary'
import type { SessionRepo } from '../_lib/repos'

const RangeQuery = z.strictObject({ from: LocalDate.optional(), to: LocalDate.optional() })

const MAX_SETS = 100
/** How many days back a session may be logged: 1 = today and yesterday (late-night logging). */
export const MAX_BACKFILL_DAYS = 1
const MAX_RANGE_DAYS = 92
const DEFAULT_RANGE_DAYS = 42 // six weeks for the progress screen (F7)

const sessionView = ({ userId: _owner, ...rest }: Session) => rest

const toSet = (
  s: SetInput,
  sessionId: string,
  profile: Profile,
  faceCheck: FaceCheck | undefined,
  faceCheckUsed: boolean,
): WorkoutSet => {
  const { faceCheckId, trackingIssue, ...fields } = s
  const verification = decideSetVerification({
    method: s.method,
    ...(trackingIssue && { trackingIssue }),
    ...(faceCheckId && { faceCheckId }),
    ...(faceCheck && {
      faceCheck: {
        passed: faceCheck.passed,
        ...(faceCheck.reason && { reason: faceCheck.reason }),
      },
    }),
    faceCheckUsed,
    faceConsent: profile.faceConsent,
    faceEnrolled: profile.faceId !== undefined,
  })
  // Remember which check verified this set, so it can never verify another (§6.6).
  return {
    ...fields,
    setId: randomUUID(),
    sessionId,
    ...verification,
    ...(verification.verified && faceCheckId && { faceCheckId }),
  }
}

export const makeSessionsHandler = (repo: SessionRepo, now: () => Date = () => new Date()) =>
  router({
    'POST /sessions': async ({ userId, event }) => {
      const { sets, ...fields } = parseBody(event, SessionInput)
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      const today = localDate(profile.timezone, now())
      if (fields.date > today)
        throw new HttpError(400, 'validation_failed', 'date: cannot be in the future')
      // A planned day with no log by the end of that day is a miss (§6.1); no rewriting history.
      if (fields.date < addDays(today, -MAX_BACKFILL_DAYS))
        throw new HttpError(400, 'date_out_of_range', 'date: only today or yesterday can be logged')

      if (fields.checkInId && !(await repo.getCheckIn(userId, fields.checkInId))) throw notFound()
      const existing = await repo.getSession(userId, fields.date)
      if ((existing?.sets.length ?? 0) + sets.length > MAX_SETS)
        throw new HttpError(400, 'validation_failed', `sets: at most ${MAX_SETS} per session`)

      // A face check counts only if it is the caller's own, from the same day, and a real check.
      const resolve = async (id: string | undefined) => {
        const c = id ? await repo.getFaceCheck(userId, id) : undefined
        return c && c.localDate === fields.date && c.kind !== 'liveness_session' ? c : undefined
      }
      const checks = await Promise.all(sets.map((s) => resolve(s.faceCheckId)))
      const livenessToday = (await repo.listFaceChecks(userId, fields.date)).some(
        (c) => c.kind === 'liveness' && c.passed,
      )
      // One still verifies one set: a check that verified a stored set, or an earlier set here, is used up.
      const stored = new Set((existing?.sets ?? []).flatMap((x) => x.faceCheckId ?? []))
      const usedBefore = (i: number) => {
        const id = sets[i]!.faceCheckId
        return !!id && (stored.has(id) || sets.slice(0, i).some((p) => p.faceCheckId === id))
      }
      const sessionId = existing?.sessionId ?? randomUUID()
      const session: Session = {
        ...fields,
        sessionId,
        userId,
        livenessPassed: (existing?.livenessPassed ?? false) || livenessToday,
        sets: [
          ...(existing?.sets ?? []),
          ...sets.map((s, i) => toSet(s, sessionId, profile, checks[i], usedBefore(i))),
        ],
      }
      await repo.putSession(session)
      await refreshMemberStats(repo, userId, now())
      return json(existing ? 200 : 201, { session: sessionView(session) })
    },

    'GET /sessions': async ({ userId, event }) => {
      const query = validate(RangeQuery, event.queryStringParameters ?? {})
      const profile = await repo.getProfile(userId)
      if (!profile) return json(200, { sessions: [] })
      const to = query.to ?? localDate(profile.timezone, now())
      const from = query.from ?? addDays(to, -(DEFAULT_RANGE_DAYS - 1))
      const span = daysBetween(from, to)
      if (span < 0) throw new HttpError(400, 'validation_failed', 'from: must be on or before to')
      if (span >= MAX_RANGE_DAYS)
        throw new HttpError(400, 'validation_failed', `Range is at most ${MAX_RANGE_DAYS} days`)

      const sessions = await repo.listSessions(userId, { from, to })
      return json(200, {
        sessions: sessions
          .filter((s) => s.userId === userId) // defence in depth: never return another user's records
          .sort((a, b) => b.date.localeCompare(a.date))
          .map(sessionView),
      })
    },
  })
