// Route group: POST /sessions, GET /sessions.
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  LocalDate,
  SessionInput,
  type Profile,
  type Session,
  type SetInput,
  type WorkoutSet,
} from '../../../shared/types'
import { addDays, daysBetween, localDate } from '../../../shared/rules/dates'
import { decideSetVerification } from '../../../shared/rules/verification'
import { HttpError, json, parseBody, profileRequired, router, validate } from '../_lib/http'
import type { SessionRepo } from '../_lib/repos'

const RangeQuery = z.strictObject({ from: LocalDate.optional(), to: LocalDate.optional() })

const MAX_SETS = 100
const MAX_RANGE_DAYS = 92
const DEFAULT_RANGE_DAYS = 42 // six weeks for the progress screen (F7)

const sessionView = ({ userId: _owner, ...rest }: Session) => rest

const toSet = (s: SetInput, sessionId: string, profile: Profile): WorkoutSet => {
  const { faceCheckId, trackingIssue, ...fields } = s
  // shortcut: face checks are resolved on Day 4; until then a faceCheckId yields check_error.
  const verification = decideSetVerification({
    method: s.method,
    ...(trackingIssue && { trackingIssue }),
    ...(faceCheckId && { faceCheckId }),
    faceConsent: profile.faceConsent,
    faceEnrolled: profile.faceId !== undefined,
  })
  return { ...fields, setId: randomUUID(), sessionId, ...verification }
}

export const makeSessionsHandler = (repo: SessionRepo, now: () => Date = () => new Date()) =>
  router({
    'POST /sessions': async ({ userId, event }) => {
      const { sets, ...fields } = parseBody(event, SessionInput)
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      if (fields.date > localDate(profile.timezone, now()))
        throw new HttpError(400, 'validation_failed', 'date: cannot be in the future')

      // shortcut: checkInId ownership is checked once check-ins exist (Day 2).
      const existing = await repo.getSession(userId, fields.date)
      if ((existing?.sets.length ?? 0) + sets.length > MAX_SETS)
        throw new HttpError(400, 'validation_failed', `sets: at most ${MAX_SETS} per session`)

      const sessionId = existing?.sessionId ?? randomUUID()
      const session: Session = {
        ...fields,
        sessionId,
        userId,
        livenessPassed: existing?.livenessPassed ?? false,
        sets: [...(existing?.sets ?? []), ...sets.map((s) => toSet(s, sessionId, profile))],
      }
      await repo.putSession(session)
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
