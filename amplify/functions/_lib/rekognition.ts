// Narrow wrapper over Rekognition so handlers stay testable. Server-side only; no image is ever stored.
import {
  CreateFaceLivenessSessionCommand,
  DeleteFacesCommand,
  type FeedbackCode,
  GetFaceLivenessSessionResultsCommand,
  IndexFacesCommand,
  RekognitionClient,
  SearchFacesByImageCommand,
} from '@aws-sdk/client-rekognition'

/** Spec §6.6: a match needs ≥ 95% similarity to the user's own faceId. */
export const MATCH_THRESHOLD = 95
/**
 * Liveness confidence needed to count as a live person, at enrolment and at workout start.
 * User decision 2026-12-20: 70, after real scores of ~78 in bright light (was 90). Lower = easier to spoof.
 */
export const LIVENESS_THRESHOLD = 70

export interface FaceService {
  createLivenessSession(): Promise<string>
  /** `feedback`: what Rekognition saw in the video that hurt the score (low light, eyes closed…). */
  livenessResult(
    sessionId: string,
  ): Promise<{ live: boolean; referenceImage?: Uint8Array; feedback?: FeedbackCode[] }>
  /** faceId of the indexed face, or undefined when no usable face was found. */
  indexFace(image: Uint8Array, userId: string): Promise<string | undefined>
  /** Best match ≥ threshold, 'no_face' when the image has no face, undefined when nobody matches. */
  searchFace(
    image: Uint8Array,
  ): Promise<{ faceId: string; similarity: number } | 'no_face' | undefined>
  deleteFace(faceId: string): Promise<void>
}

export const rekognitionFaceService = (
  collectionId: string,
  client: Pick<RekognitionClient, 'send'> = new RekognitionClient({}),
): FaceService => ({
  async createLivenessSession() {
    const out = await client.send(new CreateFaceLivenessSessionCommand({}))
    if (!out.SessionId) throw new Error('no_session_id')
    return out.SessionId
  },
  async livenessResult(sessionId) {
    const out = await client.send(
      new GetFaceLivenessSessionResultsCommand({ SessionId: sessionId }),
    )
    const live = out.Status === 'SUCCEEDED' && (out.Confidence ?? 0) >= LIVENESS_THRESHOLD
    const bytes = out.ReferenceImage?.Bytes
    const feedback = (out.Feedback ?? []).flatMap((f) => f.Code ?? [])
    // Why a check failed, for tuning the threshold. No user, session or image data.
    if (!live || !bytes)
      console.warn('liveness_not_passed', {
        status: out.Status,
        confidence: out.Confidence,
        feedback,
        referenceImage: !!bytes,
      })
    return {
      live,
      ...(bytes && { referenceImage: bytes }),
      ...(feedback.length > 0 && { feedback }),
    }
  },
  async indexFace(image, userId) {
    const out = await client.send(
      new IndexFacesCommand({
        CollectionId: collectionId,
        Image: { Bytes: image },
        ExternalImageId: userId,
        MaxFaces: 1,
        QualityFilter: 'AUTO',
      }),
    )
    const faceId = out.FaceRecords?.[0]?.Face?.FaceId
    if (!faceId)
      console.warn('face_not_indexed', {
        reasons: out.UnindexedFaces?.flatMap((f) => f.Reasons ?? []) ?? [],
      })
    return faceId
  },
  async searchFace(image) {
    try {
      const out = await client.send(
        new SearchFacesByImageCommand({
          CollectionId: collectionId,
          Image: { Bytes: image },
          MaxFaces: 1,
          FaceMatchThreshold: MATCH_THRESHOLD,
        }),
      )
      const m = out.FaceMatches?.[0]
      return m?.Face?.FaceId && m.Similarity !== undefined
        ? { faceId: m.Face.FaceId, similarity: m.Similarity }
        : undefined
    } catch (err) {
      // Rekognition answers "no face in the image" with InvalidParameterException.
      if (err instanceof Error && err.name === 'InvalidParameterException') return 'no_face'
      throw err
    }
  },
  async deleteFace(faceId) {
    await client.send(new DeleteFacesCommand({ CollectionId: collectionId, FaceIds: [faceId] }))
  },
})
