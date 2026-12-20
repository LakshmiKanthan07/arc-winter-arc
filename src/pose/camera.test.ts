import { afterEach, expect, test, vi } from 'vitest'
import { startCamera } from './camera'

afterEach(() => vi.unstubAllGlobals())

test('if the video can’t play, the camera is turned off and the error is passed on', async () => {
  const stop = vi.fn()
  const stream = { getTracks: () => [{ stop }] }
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => stream } })
  const video = (play: () => Promise<void>) => ({ play }) as unknown as HTMLVideoElement
  expect(await startCamera(video(async () => {}))).toBe(stream)
  expect(stop).not.toHaveBeenCalled()
  await expect(startCamera(video(() => Promise.reject(new Error('aborted'))))).rejects.toThrow(
    'aborted',
  )
  expect(stop).toHaveBeenCalledOnce()
})
