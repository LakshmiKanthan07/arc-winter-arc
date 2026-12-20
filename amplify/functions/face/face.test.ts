import { beforeEach, describe, expect, it, vi } from 'vitest'
import { event, memoryRepo, parse, profile } from '../_lib/testing'
import type { FaceService } from '../_lib/rekognition'
import { makeFaceHandler } from './face'

const NOW = new Date('2026-12-17T06:00:00Z')
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')
const REF = new Uint8Array([0xff, 0xd8, 9])

let repo: ReturnType<typeof memoryRepo>
let faces: { [K in keyof FaceService]: ReturnType<typeof vi.fn> } & FaceService
let n = 0
const make = () =>
  makeFaceHandler({ repo, faces, newId: (d) => `${d}_${++n}`, region: 'us-east-1', now: () => NOW })
const call = (route: string, sub: string | undefined, body?: unknown) =>
  make()(event(route, { ...(sub && { sub }), ...(body !== undefined && { body }) }))

beforeEach(() => {
  repo = memoryRepo()
  repo.profiles.set('u1', profile('u1', { faceConsent: true }))
  faces = {
    createLivenessSession: vi.fn(async () => 'sess-1'),
    livenessResult: vi.fn(async () => ({ live: true, referenceImage: REF })),
    indexFace: vi.fn(async () => 'face-1'),
    searchFace: vi.fn(async () => ({ faceId: 'face-1', similarity: 99 })),
    deleteFace: vi.fn(async () => {}),
  } as never
})

const startSession = async (sub = 'u1') =>
  parse(await call('POST /face/liveness-session', sub, {})).sessionId as string

describe('auth & consent', () => {
  it.each([
    'POST /face/liveness-session',
    'POST /face/enroll',
    'POST /face/verify',
    'DELETE /face',
  ])('%s without a sub → 401', async (r) => {
    expect((await call(r, undefined, {})).statusCode).toBe(401)
  })
  it.each(['POST /face/liveness-session', 'POST /face/enroll', 'POST /face/verify'])(
    '%s without face consent → 403',
    async (r) => {
      repo.profiles.set('u1', profile('u1', { faceConsent: false }))
      const body =
        r === 'POST /face/verify'
          ? { kind: 'still', imageBase64: JPEG }
          : r === 'POST /face/enroll'
            ? { sessionId: 'sess-1' }
            : {}
      expect(parse(await call(r, 'u1', body)).error.code).toBe('consent_required')
      expect(faces.createLivenessSession).not.toHaveBeenCalled()
    },
  )
})

describe('enrolment', () => {
  it('liveness → index under userId → only faceId stored', async () => {
    const sessionId = await startSession()
    expect(parse(await call('POST /face/enroll', 'u1', { sessionId }))).toEqual({
      faceEnrolled: true,
    })
    expect(faces.indexFace).toHaveBeenCalledWith(REF, 'u1')
    expect(repo.profiles.get('u1')?.faceId).toBe('face-1')
    expect(JSON.stringify(repo.faceChecks)).not.toMatch(/255|216/) // no image bytes stored
  })
  it('re-enrolling replaces and deletes the old face', async () => {
    repo.profiles.set('u1', profile('u1', { faceId: 'old' }))
    await call('POST /face/enroll', 'u1', { sessionId: await startSession() })
    expect(faces.deleteFace).toHaveBeenCalledWith('old')
  })
  it('failed liveness → 422, nothing indexed', async () => {
    faces.livenessResult.mockResolvedValue({ live: false })
    const res = await call('POST /face/enroll', 'u1', { sessionId: await startSession() })
    expect(res.statusCode).toBe(422)
    expect(faces.indexFace).not.toHaveBeenCalled()
  })
  it.each([
    ['low light', { live: false, feedback: ['LOW_LIGHTING_DETECTED'] }, /too dark/],
    ['eyes closed', { live: false, feedback: ['EYES_CLOSED_DETECTED'] }, /eyes were closed/],
    ['no reason given', { live: false }, /screen brightness/],
    ['a code newer than this build', { live: false, feedback: ['NEW_CODE'] }, /screen brightness/],
    ['live, but no picture', { live: true }, /clear enough picture/],
  ])('failed enrolment says what to change: %s', async (_l, result, text) => {
    faces.livenessResult.mockResolvedValue(result)
    const res = await call('POST /face/enroll', 'u1', { sessionId: await startSession() })
    expect(res.statusCode).toBe(422)
    expect(parse(res).error.code).toBe('liveness_failed')
    expect(parse(res).error.message).toMatch(text)
    expect(repo.profiles.get('u1')).not.toHaveProperty('faceId')
  })
  it('live, but the face can’t be indexed → says the picture was unclear, not the light', async () => {
    faces.indexFace.mockResolvedValue(undefined)
    const res = await call('POST /face/enroll', 'u1', { sessionId: await startSession() })
    expect(parse(res).error.message).toMatch(/clear enough picture/)
    expect(repo.profiles.get('u1')).not.toHaveProperty('faceId')
  })
  it('another user’s liveness session → 404', async () => {
    repo.profiles.set('u2', profile('u2', { faceConsent: true }))
    const theirs = await startSession('u2')
    expect((await call('POST /face/enroll', 'u1', { sessionId: theirs })).statusCode).toBe(404)
    expect(faces.indexFace).not.toHaveBeenCalled()
  })
  it('bad body → 400', async () => {
    expect((await call('POST /face/enroll', 'u1', { sessionId: '../x' })).statusCode).toBe(400)
    expect(
      (await call('POST /face/enroll', 'u1', { sessionId: 's', faceId: 'x' })).statusCode,
    ).toBe(400)
  })
})

describe('verify (never blocks: 200 even when failing)', () => {
  beforeEach(() => repo.profiles.set('u1', profile('u1', { faceConsent: true, faceId: 'face-1' })))

  it('still frame of the owner (≥ 95%) passes and is stored as a check', async () => {
    const out = parse(await call('POST /face/verify', 'u1', { kind: 'still', imageBase64: JPEG }))
    expect(out).toMatchObject({ passed: true, reason: null, validOn: '2026-12-17' })
    expect(repo.faceChecks.find((c) => c.checkId === out.faceCheckId)).toMatchObject({
      userId: 'u1',
      passed: true,
      kind: 'still',
    })
  })
  it.each([
    ['another person (other faceId)', { faceId: 'face-2', similarity: 99 }],
    ['below 95%', { faceId: 'face-1', similarity: 94.9 }],
    ['no match', undefined],
    ['no face in frame', 'no_face'],
  ])('%s → face_mismatch', async (_l, m) => {
    faces.searchFace.mockResolvedValue(m)
    const res = await call('POST /face/verify', 'u1', { kind: 'still', imageBase64: JPEG })
    expect(res.statusCode).toBe(200)
    expect(parse(res)).toMatchObject({ passed: false, reason: 'face_mismatch' })
  })
  it('Rekognition error → check_error (200)', async () => {
    faces.searchFace.mockRejectedValue(new Error('throttled'))
    expect(
      parse(await call('POST /face/verify', 'u1', { kind: 'still', imageBase64: JPEG })),
    ).toMatchObject({ passed: false, reason: 'check_error' })
  })
  it('liveness kind: printed photo fails liveness; live owner passes', async () => {
    let sessionId = await startSession()
    faces.livenessResult.mockResolvedValueOnce({ live: false })
    expect(
      parse(await call('POST /face/verify', 'u1', { kind: 'liveness', sessionId })).reason,
    ).toBe('liveness_failed')
    sessionId = await startSession()
    const out = parse(await call('POST /face/verify', 'u1', { kind: 'liveness', sessionId }))
    expect(out.passed).toBe(true)
    expect(repo.faceChecks.some((c) => c.kind === 'liveness' && c.passed)).toBe(true)
  })
  it('not enrolled → no_face_enrolled without calling Rekognition', async () => {
    repo.profiles.set('u1', profile('u1', { faceConsent: true }))
    expect(
      parse(await call('POST /face/verify', 'u1', { kind: 'still', imageBase64: JPEG })).reason,
    ).toBe('no_face_enrolled')
    expect(faces.searchFace).not.toHaveBeenCalled()
  })
  it('non-JPEG → 400; over 1 MB → 413; server fields → 400', async () => {
    expect(
      (
        await call('POST /face/verify', 'u1', {
          kind: 'still',
          imageBase64: Buffer.from('GIF89a').toString('base64'),
        })
      ).statusCode,
    ).toBe(400)
    expect(
      (await call('POST /face/verify', 'u1', { kind: 'still', imageBase64: 'A'.repeat(1_500_000) }))
        .statusCode,
    ).toBe(413)
    expect(
      (await call('POST /face/verify', 'u1', { kind: 'still', imageBase64: JPEG, passed: true }))
        .statusCode,
    ).toBe(400)
  })
})

describe('DELETE /face', () => {
  it('deletes from the collection and clears faceId, even without consent', async () => {
    repo.profiles.set('u1', profile('u1', { faceConsent: false, faceId: 'face-1' }))
    expect((await call('DELETE /face', 'u1')).statusCode).toBe(204)
    expect(faces.deleteFace).toHaveBeenCalledWith('face-1')
    expect(repo.profiles.get('u1')).not.toHaveProperty('faceId')
  })
  it('idempotent when nothing is enrolled', async () => {
    expect((await call('DELETE /face', 'u1')).statusCode).toBe(204)
    expect(faces.deleteFace).not.toHaveBeenCalled()
  })
})
