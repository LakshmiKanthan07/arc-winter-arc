import * as db from '../_lib/db'
import { rekognitionFaceService } from '../_lib/rekognition'
import { makeFaceHandler } from './face'

export const handler = makeFaceHandler({
  repo: db,
  faces: rekognitionFaceService(process.env.ARC_FACE_COLLECTION ?? ''),
  newId: db.newDatedId,
  region: process.env.AWS_REGION ?? '',
})
