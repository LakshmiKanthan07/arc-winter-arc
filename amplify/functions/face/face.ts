// Route group: /face/*. Spec §6.6. A failed check never blocks a workout: verify answers 200 with passed:false.
// Only the Rekognition faceId is stored; images are used in memory and dropped.
import type { FeedbackCode } from '@aws-sdk/client-rekognition'
import { z } from 'zod'
import {
  STILL_FRAME_MAX_BASE64,
  StillFrameInput,
  type FaceCheck,
  type Profile,
  type UnverifiedReason,
} from '../../../shared/types'
import { addDays, localDate } from '../../../shared/rules/dates'
import {
  HttpError,
  json,
  noContent,
  notFound,
  parseBody,
  profileRequired,
  router,
} from '../_lib/http'
import type { FaceService } from '../_lib/rekognition'
import { MATCH_THRESHOLD } from '../_lib/rekognition'
import type { FaceRepo } from '../_lib/repos'

/** What to change before trying again, in our words (the score itself is never shown). */
const LIVENESS_TIPS: Record<FeedbackCode, string> = {
  LOW_LIGHTING_DETECTED: 'It was too dark. Face a window or a lamp and try again.',
  HIGH_LIGHTING_DETECTED: 'It was too bright. Move away from direct light and try again.',
  FACE_OBSTRUCTION_DETECTED: 'Something covered your face. Uncover it and try again.',
  FACE_NOT_VISIBLE: 'Your whole face wasn’t in view. Keep it inside the oval and try again.',
  FACE_NOT_ALIGNED: 'Your head was tilted. Look straight at the camera and try again.',
  EYES_CLOSED_DETECTED: 'Your eyes were closed. Keep them open and try again.',
  LOW_VIDEO_QUALITY_DETECTED: 'The video was unclear. Wipe the lens, hold still and try again.',
}
const LIVENESS_TIP =
  'The check couldn’t confirm it was you live. Turn your screen brightness up, hold the phone at eye level and try again.'
const FACE_UNCLEAR =
  'The check didn’t get a clear enough picture of your face. Hold still, look straight at the camera and try again.'

export interface FaceDeps {
  repo: FaceRepo
  faces: FaceService
  newId: (localDate: string) => string
  region: string
  now?: () => Date
}

const SessionId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/, 'Invalid session id')
const EnrollBody = z.strictObject({ sessionId: SessionId })
const VerifyBody = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('liveness'), sessionId: SessionId }),
  StillFrameInput.extend({ kind: z.literal('still') }),
])
/** Base64 frame + a little JSON around it. */
const MAX_BODY_CHARS = STILL_FRAME_MAX_BASE64 + 1024

const lsId = (date: string, sessionId: string) => `${date}_ls_${sessionId}`
const isJpeg = (b: Uint8Array) => b.length > 2 && b[0] === 0xff && b[1] === 0xd8

export const makeFaceHandler = ({
  repo,
  faces,
  newId,
  region,
  now = () => new Date(),
}: FaceDeps) => {
  const consentedProfile = async (userId: string): Promise<Profile> => {
    const profile = await repo.getProfile(userId)
    if (!profile) throw profileRequired()
    if (!profile.faceConsent) throw new HttpError(403, 'consent_required', 'Face consent is off')
    return profile
  }

  /** The liveness session must be one this user created (today or yesterday, for midnight). */
  const ownSession = async (userId: string, today: string, sessionId: string) => {
    for (const d of [today, addDays(today, -1)])
      if (await repo.getFaceCheck(userId, lsId(d, sessionId))) return
    throw notFound()
  }

  const match = async (image: Uint8Array, faceId: string): Promise<UnverifiedReason | null> => {
    const m = await faces.searchFace(image)
    return m !== 'no_face' && m?.faceId === faceId && m.similarity >= MATCH_THRESHOLD
      ? null
      : 'face_mismatch'
  }

  return router({
    'POST /face/liveness-session': async ({ userId }) => {
      const profile = await consentedProfile(userId)
      const today = localDate(profile.timezone, now())
      const sessionId = await faces.createLivenessSession()
      await repo.putFaceCheck({
        checkId: lsId(today, sessionId),
        userId,
        localDate: today,
        kind: 'liveness_session',
        passed: false,
      })
      return json(200, { sessionId, region })
    },

    'POST /face/enroll': async ({ userId, event }) => {
      const { sessionId } = parseBody(event, EnrollBody)
      const profile = await consentedProfile(userId)
      const today = localDate(profile.timezone, now())
      await ownSession(userId, today, sessionId)

      const result = await faces.livenessResult(sessionId)
      if (!result.live) {
        const tip = result.feedback?.map((code) => LIVENESS_TIPS[code]).find(Boolean)
        throw new HttpError(422, 'liveness_failed', tip ?? LIVENESS_TIP)
      }
      const faceId = result.referenceImage && (await faces.indexFace(result.referenceImage, userId))
      if (!faceId) throw new HttpError(422, 'liveness_failed', FACE_UNCLEAR)

      await repo.putProfile({ ...profile, faceId })
      if (profile.faceId && profile.faceId !== faceId) await faces.deleteFace(profile.faceId)
      await repo.putFaceCheck({
        checkId: newId(today),
        userId,
        localDate: today,
        kind: 'liveness',
        passed: true,
      })
      return json(200, { faceEnrolled: true })
    },

    'POST /face/verify': async ({ userId, event }) => {
      if ((event.body?.length ?? 0) > MAX_BODY_CHARS)
        throw new HttpError(413, 'payload_too_large', 'Still frame must be at most 1 MB')
      const body = parseBody(event, VerifyBody)
      const profile = await consentedProfile(userId)
      const today = localDate(profile.timezone, now())

      let reason: UnverifiedReason | null
      if (!profile.faceId) reason = 'no_face_enrolled'
      else if (body.kind === 'liveness') {
        await ownSession(userId, today, body.sessionId)
        try {
          const r = await faces.livenessResult(body.sessionId)
          reason =
            !r.live || !r.referenceImage
              ? 'liveness_failed'
              : await match(r.referenceImage, profile.faceId)
        } catch (err) {
          console.error('face_check_error', { name: err instanceof Error ? err.name : 'unknown' })
          reason = 'check_error'
        }
      } else {
        const image = new Uint8Array(Buffer.from(body.imageBase64, 'base64'))
        if (!isJpeg(image))
          throw new HttpError(400, 'validation_failed', 'imageBase64: must be a JPEG')
        try {
          reason = await match(image, profile.faceId)
        } catch (err) {
          console.error('face_check_error', { name: err instanceof Error ? err.name : 'unknown' })
          reason = 'check_error'
        }
      }

      const check: FaceCheck = {
        checkId: newId(today),
        userId,
        localDate: today,
        kind: body.kind,
        passed: reason === null,
        ...(reason && { reason }),
      }
      await repo.putFaceCheck(check)
      return json(200, { faceCheckId: check.checkId, passed: check.passed, reason, validOn: today })
    },

    // No consent needed: withdrawing consent must always be able to remove the face.
    'DELETE /face': async ({ userId }) => {
      const profile = await repo.getProfile(userId)
      if (profile?.faceId) {
        await faces.deleteFace(profile.faceId)
        const { faceId: _gone, ...rest } = profile
        await repo.putProfile(rest)
      }
      return noContent()
    },
  })
}
