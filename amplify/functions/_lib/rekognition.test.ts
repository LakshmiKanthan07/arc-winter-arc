import {
  CreateFaceLivenessSessionCommand,
  DeleteFacesCommand,
  GetFaceLivenessSessionResultsCommand,
  IndexFacesCommand,
  RekognitionClient,
  SearchFacesByImageCommand,
} from '@aws-sdk/client-rekognition'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { rekognitionFaceService } from './rekognition'

const rk = mockClient(RekognitionClient)
const svc = () =>
  rekognitionFaceService('arc-faces', new RekognitionClient({ region: 'us-east-1' }))
const img = new Uint8Array([0xff, 0xd8, 1])

beforeEach(() => rk.reset())

describe('rekognitionFaceService (SDK mocked)', () => {
  it('creates a liveness session', async () => {
    rk.on(CreateFaceLivenessSessionCommand).resolves({ SessionId: 'sess-1' })
    expect(await svc().createLivenessSession()).toBe('sess-1')
  })
  it('liveness passes only on SUCCEEDED with confidence ≥ 90', async () => {
    rk.on(GetFaceLivenessSessionResultsCommand).resolves({
      SessionId: 's',
      Status: 'SUCCEEDED',
      Confidence: 90,
      ReferenceImage: { Bytes: img },
    })
    expect(await svc().livenessResult('s')).toEqual({ live: true, referenceImage: img })
    rk.on(GetFaceLivenessSessionResultsCommand).resolves({
      SessionId: 's',
      Status: 'SUCCEEDED',
      Confidence: 89.9,
    })
    expect((await svc().livenessResult('s')).live).toBe(false)
    rk.on(GetFaceLivenessSessionResultsCommand).resolves({
      SessionId: 's',
      Status: 'FAILED',
      Confidence: 99,
    })
    expect((await svc().livenessResult('s')).live).toBe(false)
  })
  it('returns the feedback codes and logs why a check failed, with no session or image data', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    rk.on(GetFaceLivenessSessionResultsCommand).resolves({
      SessionId: 'secret-session',
      Status: 'SUCCEEDED',
      Confidence: 45.2,
      ReferenceImage: { Bytes: img },
      Feedback: [{ Code: 'LOW_LIGHTING_DETECTED', Message: 'AWS text' }],
    })
    expect(await svc().livenessResult('secret-session')).toEqual({
      live: false,
      referenceImage: img,
      feedback: ['LOW_LIGHTING_DETECTED'],
    })
    expect(warn.mock.calls).toEqual([
      [
        'liveness_not_passed',
        {
          status: 'SUCCEEDED',
          confidence: 45.2,
          feedback: ['LOW_LIGHTING_DETECTED'],
          referenceImage: true,
        },
      ],
    ])
    warn.mockRestore()
  })
  it('a face Rekognition won’t index → undefined, with the reasons logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    rk.on(IndexFacesCommand).resolves({
      FaceRecords: [],
      UnindexedFaces: [{ Reasons: ['LOW_SHARPNESS'] }],
    })
    expect(await svc().indexFace(img, 'u1')).toBeUndefined()
    expect(warn).toHaveBeenCalledWith('face_not_indexed', { reasons: ['LOW_SHARPNESS'] })
    warn.mockRestore()
  })
  it('indexes one face under the userId and returns only its faceId', async () => {
    rk.on(IndexFacesCommand).resolves({ FaceRecords: [{ Face: { FaceId: 'face-1' } }] })
    expect(await svc().indexFace(img, 'u1')).toBe('face-1')
    expect(rk.commandCalls(IndexFacesCommand)[0]!.args[0].input).toMatchObject({
      CollectionId: 'arc-faces',
      ExternalImageId: 'u1',
      MaxFaces: 1,
    })
  })
  it('search uses the 95% threshold; no face → "no_face"', async () => {
    rk.on(SearchFacesByImageCommand).resolves({
      FaceMatches: [{ Similarity: 97.5, Face: { FaceId: 'face-1' } }],
    })
    expect(await svc().searchFace(img)).toEqual({ faceId: 'face-1', similarity: 97.5 })
    expect(rk.commandCalls(SearchFacesByImageCommand)[0]!.args[0].input.FaceMatchThreshold).toBe(95)
    rk.on(SearchFacesByImageCommand).resolves({ FaceMatches: [] })
    expect(await svc().searchFace(img)).toBeUndefined()
    rk.on(SearchFacesByImageCommand).rejects(
      Object.assign(new Error('no face'), { name: 'InvalidParameterException' }),
    )
    expect(await svc().searchFace(img)).toBe('no_face')
  })
  it('deletes a face from the collection', async () => {
    rk.on(DeleteFacesCommand).resolves({})
    await svc().deleteFace('face-1')
    expect(rk.commandCalls(DeleteFacesCommand)[0]!.args[0].input).toEqual({
      CollectionId: 'arc-faces',
      FaceIds: ['face-1'],
    })
  })
})
