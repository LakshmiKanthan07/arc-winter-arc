// Route group: POST /sessions, GET /sessions.
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  LocalDate,
  SessionInput,
  SetInput,
  UnverifiedReason,
  type Session,
  type WorkoutSet,
} from '../../../shared/types'
import { addDays, daysBetween, localDate } from '../../../shared/rules/dates'
import { decideSetVerification } from '../../../shared/rules/verification'
import { SessionConflictError } from '../_lib/db'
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
const MAX_DURATION_SEC = 86_400 // the schema's limit for one day
const MAX_SAVE_ATTEMPTS = 3
/** How many days back a session may be logged: 1 = today and yesterday (late-night logging). */
export const MAX_BACKFILL_DAYS = 1
const MAX_RANGE_DAYS = 92
const DEFAULT_RANGE_DAYS = 42 // six weeks for the progress screen (F7)

// shortcut: a tab opened before v2.0 may still send `faceCheckId`; accept and drop it so no set is
// lost. Use SessionInput directly once everyone has reloaded.
const SessionBody = SessionInput.extend({
  sets: z
    .array(SetInput.extend({ faceCheckId: z.unknown().optional() }))
    .max(MAX_SETS)
    .default([]),
})

/** Sessions stored before v2.0 may still hold face-check fields and reasons: never return those. */
const sessionView = (stored: Session) => {
  const {
    userId: _owner,
    livenessPassed: _l,
    sets,
    ...rest
  } = stored as Session & { livenessPassed?: unknown }
  return {
    ...rest,
    sets: sets.map((s) => {
      const {
        faceCheckId: _f,
        unverifiedReason,
        ...set
      } = s as WorkoutSet & {
        faceCheckId?: unknown
      }
      const reason = UnverifiedReason.safeParse(unverifiedReason)
      return { ...set, ...(reason.success && { unverifiedReason: reason.data }) }
    }),
  }
}

export const makeSessionsHandler = (repo: SessionRepo, now: () => Date = () => new Date()) =>
  router({
    'POST /sessions': async ({ userId, event }) => {
      const { sets, ...fields } = parseBody(event, SessionBody)
      const profile = await repo.getProfile(userId)
      if (!profile) throw profileRequired()
      const today = localDate(profile.timezone, now())
      if (fields.date > today)
        throw new HttpError(400, 'validation_failed', 'date: cannot be in the future')
      // A planned day with no log by the end of that day is a miss (§6.1); no rewriting history.
      if (fields.date < addDays(today, -MAX_BACKFILL_DAYS))
        throw new HttpError(400, 'date_out_of_range', 'date: only today or yesterday can be logged')

      if (fields.checkInId && !(await repo.getCheckIn(userId, fields.checkInId))) throw notFound()
      // IDs are fixed before the first attempt, so a retry cannot add the same set twice.
      const newSessionId = randomUUID()
      const sent = sets.map(({ faceCheckId: _old, trackingIssue, setId = randomUUID(), ...s }) => ({
        ...s,
        setId,
        ...decideSetVerification({ trackingIssue }),
      }))

      for (let attempt = 1; attempt <= MAX_SAVE_ATTEMPTS; attempt++) {
        const existing = await repo.getSession(userId, fields.date)
        const sessionId = existing?.sessionId ?? newSessionId
        const daySets: WorkoutSet[] = [...(existing?.sets ?? [])]
        const seen = new Set(daySets.map((s) => s.setId))
        for (const s of sent) {
          if (seen.has(s.setId)) continue
          seen.add(s.setId)
          daySets.push({ ...s, sessionId })
        }
        if (daySets.length > MAX_SETS)
          throw new HttpError(400, 'validation_failed', `sets: at most ${MAX_SETS} per session`)

        // A workout counts only if the camera counted at least one set that day.
        if (fields.status !== 'skipped' && !daySets.some((s) => s.method === 'camera'))
          throw new HttpError(
            400,
            'camera_set_required',
            'Count at least one set with the camera to log this workout. You can still mark the day as skipped.',
          )

        const session: Session = {
          ...fields,
          // The app resends its first total, so the day's sets decide the time.
          durationSec: daySets.length
            ? Math.min(
                daySets.reduce((n, s) => n + s.durationSec + s.restSec, 0),
                MAX_DURATION_SEC,
              )
            : fields.durationSec,
          sessionId,
          userId,
          sets: daySets,
        }
        try {
          await repo.putSession(session, existing)
        } catch (err) {
          if (err instanceof SessionConflictError) continue
          throw err
        }
        await refreshMemberStats(repo, userId, now())
        return json(existing ? 200 : 201, { session: sessionView(session) })
      }
      throw new HttpError(
        409,
        'conflict',
        'Another save for this day was happening at the same time. Please try again.',
      )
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
