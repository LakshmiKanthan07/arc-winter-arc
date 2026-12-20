import type { PoseLandmarker } from '@mediapipe/tasks-vision'

// Model and wasm are downloaded to the device; video frames are processed here and never uploaded.
const VERSION = '1.4.0'
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

let cached: Promise<PoseLandmarker> | null = null

/** Loads MediaPipe Pose Landmarker once (numPoses: 2 so a second person can be spotted). */
export function loadLandmarker(): Promise<PoseLandmarker> {
  cached ??= import('@mediapipe/tasks-vision')
    .then(async ({ FilesetResolver, PoseLandmarker }) =>
      PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(WASM), {
        baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numPoses: 2,
      }),
    )
    .catch((e: unknown) => {
      cached = null // allow a retry later
      throw e
    })
  return cached
}

export async function startCamera(video: HTMLVideoElement): Promise<MediaStream> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
    audio: false,
  })
  try {
    video.srcObject = stream
    await video.play()
  } catch (e) {
    stopCamera(stream) // the caller never gets this stream, so nothing else could turn it off
    throw e
  }
  return stream
}

export function stopCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop())
}
