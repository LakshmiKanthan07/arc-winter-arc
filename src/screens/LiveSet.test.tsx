// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { localDate } from '../forms/schemas'
import { pendingSets } from '../lib/todaySets'
import { mockClient } from '../api/client'
import type { FaceCheck } from '../api/types'
import { renderAt } from '../test-utils'

// Warm the lazy route chunk outside the 5 s test timeout (it is slow under a full parallel run).
beforeAll(() => import('./LiveSet'))

// No network or camera in unit tests. `cam.on` switches on a fake camera + pose model.
const cam = vi.hoisted(() => ({ on: false }))
vi.mock('../pose/camera', async (orig) => ({
  ...(await orig<typeof import('../pose/camera')>()),
  loadLandmarker: () =>
    cam.on
      ? Promise.resolve({ detectForVideo: () => ({ landmarks: [] }) })
      : Promise.reject(new Error('offline in tests')),
  startCamera: () =>
    cam.on ? Promise.resolve({} as MediaStream) : Promise.reject(new Error('no camera')),
  stopCamera: () => {},
  captureStill: () => 'c3RpbGw=',
}))

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  localStorage.clear()
  cam.on = false
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** Mock API whose user has opted in to face checks and enrolled. */
function faceApi(verify: () => Promise<FaceCheck>) {
  const api = mockClient({ delayMs: 0 })
  const getProfile = api.getProfile.bind(api)
  api.getProfile = async () => ({ ...(await getProfile()), faceConsent: true, faceEnrolled: true })
  api.createLivenessSession = async () => ({ sessionId: 'ls-1', region: 'us-east-1' })
  api.verifyFace = vi.fn(verify)
  return api
}

let faceResult: string | null = null

async function cameraSet(api: ReturnType<typeof mockClient>) {
  cam.on = true
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  await screen.findByTestId('face-badge')
  fireEvent.click(await screen.findByTestId('finish-set'))
  faceResult = screen.queryByTestId('face-result')?.textContent ?? null
  fireEvent.click(await screen.findByTestId('save-set'))
  await screen.findByText(/sent when you save/)
  return pendingSets(localDate())[0]
}

test('no camera falls back to timer + manual count, and the set is queued for the log', async () => {
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('exercise-pushup'))
  fireEvent.click(screen.getByTestId('start-camera'))
  expect((await screen.findByTestId('set-note')).textContent).toMatch(/Camera isn’t available/)
  fireEvent.click(screen.getByTestId('reps-plus'))
  fireEvent.click(screen.getByTestId('reps-plus'))
  fireEvent.click(screen.getByTestId('finish-set'))
  fireEvent.click(await screen.findByTestId('save-set'))
  expect((await screen.findByTestId('set-note')).textContent).toMatch(/sent when you save/)
  expect(pendingSets(localDate())).toMatchObject([
    { exercise: 'pushup', reps: 2, method: 'timer', corrected: false, restSec: 0 },
  ])
  expect(pendingSets(localDate())[0]).not.toHaveProperty('trackingIssue')
  expect(screen.getByTestId('rest-timer')).toBeTruthy()
})

test('timer mode never goes below zero reps', async () => {
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('start-timer'))
  fireEvent.click(screen.getByTestId('reps-minus'))
  expect(screen.getByTestId('reps-value').textContent).toBe('0')
})

test('each camera set runs a face still check and carries its faceCheckId', async () => {
  const api = faceApi(async () => ({
    faceCheckId: 'fc-1',
    passed: true,
    reason: null,
    validOn: localDate(),
  }))
  const set = await cameraSet(api)
  expect(api.verifyFace).toHaveBeenCalledWith({ kind: 'still', imageBase64: 'c3RpbGw=' })
  expect(set).toMatchObject({ method: 'camera', faceCheckId: 'fc-1' })
  expect(faceResult).toMatch(/Face verified/)
  // The client never sends verified/points; the server decides them.
  expect(set).not.toHaveProperty('verified')
})

test('a failed face check never blocks the set; it is saved without a faceCheckId', async () => {
  const api = faceApi(() => Promise.reject(new Error('network')))
  const set = await cameraSet(api)
  expect(set).toMatchObject({ method: 'camera', reps: 0 })
  expect(faceResult).toMatch(/unverified\. It still counts in this log/)
  expect(set).not.toHaveProperty('faceCheckId')
})

test('no face check when the user has not opted in', async () => {
  const api = mockClient({ delayMs: 0 })
  api.verifyFace = vi.fn()
  cam.on = true
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  expect(api.verifyFace).not.toHaveBeenCalled()
  expect(screen.queryByTestId('face-badge')).toBeNull()
})

test('the set timer counts up while the set runs', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] })
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('start-timer'))
  const timer = () => screen.getByTestId('live-timer').textContent
  expect(timer()).toBe('0:00')
  act(() => vi.advanceTimersByTime(65_000))
  expect(timer()).toBe('1:05')
})

test('workout start runs liveness once a day, then the per-set still check', async () => {
  const api = faceApi(async () => ({
    faceCheckId: 'fc-1',
    passed: true,
    reason: null,
    validOn: localDate(),
  }))
  await cameraSet(api)
  expect(api.verifyFace).toHaveBeenCalledWith({ kind: 'liveness', sessionId: 'ls-1' })
  expect(vi.mocked(api.verifyFace).mock.calls.map(([b]) => b.kind)).toEqual(['liveness', 'still'])
  // Second set the same day: still check only.
  fireEvent.click(screen.getByTestId('start-camera'))
  fireEvent.click(await screen.findByTestId('finish-set'))
  expect(vi.mocked(api.verifyFace).mock.calls.map(([b]) => b.kind)).toEqual([
    'liveness',
    'still',
    'still',
  ])
})

test('a liveness error never blocks the workout: skip goes straight to the set', async () => {
  const api = faceApi(async () => ({
    faceCheckId: 'fc-1',
    passed: true,
    reason: null,
    validOn: localDate(),
  }))
  api.createLivenessSession = () => Promise.reject(new Error('Rekognition is unavailable'))
  cam.on = true
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  expect((await screen.findByTestId('liveness-error')).textContent).toMatch(/unavailable/)
  fireEvent.click(screen.getByTestId('liveness-cancel'))
  await screen.findByTestId('finish-set')
  expect(vi.mocked(api.verifyFace).mock.calls.map(([b]) => b.kind)).toEqual(['still'])
})

test('§14 steps 5–6: owner set shows Verified in the log, teammate set Unverified with the reason', async () => {
  let teammate = false
  const api = mockClient({ delayMs: 0, faceMismatch: () => teammate })
  const p = await api.getProfile()
  await api.putProfile({ ...p, faceConsent: true })
  await api.enrollFace('ls-enrol')
  // Step 5: owner's set, queued, then the log is saved.
  await cameraSet(api)
  expect(faceResult).toMatch(/Face verified/)
  cleanup()
  renderAt('/log', api)
  fireEvent.click(await screen.findByTestId('log-status-done'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  expect(screen.getAllByTestId('set-row').map((r) => r.dataset.verified)).toEqual(['true'])
  // Step 6: teammate's set is posted straight to the saved session, unverified.
  cleanup()
  teammate = true
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  fireEvent.click(await screen.findByTestId('finish-set'))
  expect(screen.getByTestId('face-result').textContent).toMatch(/didn’t match/)
  fireEvent.click(screen.getByTestId('save-set'))
  await screen.findByText(/added to today’s log/)
  cleanup()
  renderAt('/log', api)
  await waitFor(() => expect(screen.getAllByTestId('set-row')).toHaveLength(2))
  const rows = screen.getAllByTestId('set-row')
  expect(rows[1]!.dataset.verified).toBe('false')
  expect(rows[1]!.textContent).toMatch(/Unverified: the face didn’t match/)
})

test('demo mode: R counts reps to a low target, and the teammate toggle shows', async () => {
  sessionStorage.setItem('arc:demo', '1')
  cam.on = true
  renderAt('/live')
  expect(await screen.findByTestId('demo-teammate')).toBeTruthy()
  fireEvent.change(screen.getByTestId('target-reps'), { target: { value: '3' } })
  fireEvent.click(screen.getByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  for (let i = 0; i < 3; i++) fireEvent.keyDown(window, { key: 'r' })
  expect(screen.getByTestId('rep-count').textContent).toBe('3')
  expect(screen.getByTestId('target-reached')).toBeTruthy()
  sessionStorage.clear()
})

test('outside demo mode R does nothing and there is no teammate toggle', async () => {
  cam.on = true
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  fireEvent.keyDown(window, { key: 'r' })
  expect(screen.getByTestId('rep-count').textContent).toBe('0')
  expect(screen.queryByTestId('demo-teammate')).toBeNull()
})
