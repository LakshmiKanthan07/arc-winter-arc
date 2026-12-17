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
  video.srcObject = stream
  await video.play()
  return stream
}

export function stopCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((t) => t.stop())
}

/** One downscaled JPEG still for POST /face/verify (≤ 1 MB). The only frame that leaves the device. */
export function captureStill(video: HTMLVideoElement, width = 480): string | null {
  if (!video.videoWidth) return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = Math.round((video.videoHeight / video.videoWidth) * width)
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
  const b64 = canvas.toDataURL('image/jpeg', 0.8).split(',')[1] ?? ''
  return b64.length > 0 && b64.length <= Math.ceil((1024 * 1024 * 4) / 3) ? b64 : null
}
