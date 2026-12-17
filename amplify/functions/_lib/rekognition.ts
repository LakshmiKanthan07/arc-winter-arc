// Narrow wrapper over Rekognition so handlers stay testable. Server-side only; no image is ever stored.
import {
  CreateFaceLivenessSessionCommand,
  DeleteFacesCommand,
  GetFaceLivenessSessionResultsCommand,
  IndexFacesCommand,
  RekognitionClient,
  SearchFacesByImageCommand,
} from '@aws-sdk/client-rekognition'

/** Spec §6.6: a match needs ≥ 95% similarity to the user's own faceId. */
export const MATCH_THRESHOLD = 95
/** Liveness confidence needed to count as a live person (AWS suggests tuning per use case). */
export const LIVENESS_THRESHOLD = 90

export interface FaceService {
  createLivenessSession(): Promise<string>
  livenessResult(sessionId: string): Promise<{ live: boolean; referenceImage?: Uint8Array }>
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
    return { live, ...(bytes && { referenceImage: bytes }) }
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
    return out.FaceRecords?.[0]?.Face?.FaceId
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
