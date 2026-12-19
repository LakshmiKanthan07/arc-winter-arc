import * as db from '../_lib/db'
import type { FaceService } from '../_lib/rekognition'
import { makeProfileHandler } from './profile'

// Rekognition is only needed to delete a face (consent off, DELETE /me): load it on first use,
// so GET /profile right after sign-in doesn't pay for that SDK at cold start.
let faces: Promise<FaceService> | undefined
const loadFaces = () =>
  (faces ??= import('../_lib/rekognition').then((m) =>
    m.rekognitionFaceService(process.env.ARC_FACE_COLLECTION ?? ''),
  ))

export const handler = makeProfileHandler(db, undefined, {
  deleteFace: async (faceId) => (await loadFaces()).deleteFace(faceId),
})
