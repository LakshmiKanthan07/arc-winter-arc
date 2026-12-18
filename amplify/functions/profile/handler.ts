import * as db from '../_lib/db'
import { rekognitionFaceService } from '../_lib/rekognition'
import { makeProfileHandler } from './profile'

export const handler = makeProfileHandler(
  db,
  undefined,
  rekognitionFaceService(process.env.ARC_FACE_COLLECTION ?? ''),
)
