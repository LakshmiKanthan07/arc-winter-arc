// @vitest-environment jsdom
import { act, cleanup, configure, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { localDate } from '../forms/schemas'
import { pendingSets } from '../lib/todaySets'
import { mockClient } from '../api/client'
import { demoClient } from '../api/demo'
import { sampleCheckIn } from '../api/sample'
import { renderAt } from '../test-utils'

// Warm the lazy route chunk outside the 5 s test timeout (it is slow under a full parallel run).
beforeAll(() => import('./LiveSet'))

// No network or camera in unit tests: a fake camera (`on`) and pose model (`model`) that sees
// `people` people, can break mid-set (`broken`), and whose video `track` can end.
const cam = vi.hoisted(() => ({
  on: true,
  model: true,
  broken: false,
  people: 0,
  frames: 0,
  /** Set to hold startCamera or loadLandmarker until it resolves. */
  cameraWait: null as Promise<void> | null,
  modelWait: null as Promise<void> | null,
  track: Object.assign(new EventTarget(), { stop: vi.fn() }),
}))
vi.mock('../pose/camera', async (orig) => ({
  ...(await orig<typeof import('../pose/camera')>()),
  loadLandmarker: async () => {
    await cam.modelWait
    return cam.model
      ? Promise.resolve({
          detectForVideo: () => {
            cam.frames++
            if (cam.broken) throw new Error('context lost')
            return { landmarks: Array.from({ length: cam.people }, () => []) }
          },
        })
      : Promise.reject(new Error('offline in tests'))
  },
  startCamera: async (video: HTMLVideoElement) => {
    await cam.cameraWait
    if (!cam.on) return Promise.reject(new Error('no camera'))
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true })
    return { getVideoTracks: () => [cam.track], getTracks: () => [cam.track] }
  },
}))

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  localStorage.clear()
  Object.assign(cam, {
    on: true,
    model: true,
    broken: false,
    people: 0,
    cameraWait: null,
    modelWait: null,
    track: Object.assign(new EventTarget(), { stop: vi.fn() }),
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  sessionStorage.clear()
})

/** Start a set in demo mode and count `reps` with the scripted R key. */
async function demoSet(reps: number, api = mockClient({ delayMs: 0, sessions: [] })) {
  sessionStorage.setItem('arc:demo', '1')
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  for (let i = 0; i < reps; i++) fireEvent.keyDown(window, { key: 'r' })
  expect(screen.getByTestId('rep-count').textContent).toBe(String(reps))
  return api
}
const button = (id: string) => screen.getByTestId(id) as HTMLButtonElement

test('no camera: says so plainly and Try again starts the set; there is no way to count by hand', async () => {
  cam.on = false
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('start-camera'))
  const alert = await screen.findByTestId('camera-error')
  expect(alert.getAttribute('role')).toBe('alert')
  expect(alert.textContent).toMatch(/Camera isn’t available/)
  for (const id of ['finish-set', 'reps-plus', 'start-timer'])
    expect(screen.queryByTestId(id)).toBeNull()
  expect(button('start-camera').textContent).toBe('Try again')
  cam.on = true
  fireEvent.click(button('start-camera'))
  await screen.findByTestId('finish-set')
  expect(screen.queryByTestId('camera-error')).toBeNull()
})

test('pose model fails to load: says so and offers another try', async () => {
  cam.model = false
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('start-camera'))
  expect((await screen.findByTestId('camera-error')).textContent).toMatch(
    /pose model couldn’t load/,
  )
  expect(button('start-camera').textContent).toBe('Try again')
})

test('the camera stopping mid-set keeps the counted reps and says so', async () => {
  await demoSet(2)
  act(() => void cam.track.dispatchEvent(new Event('ended')))
  expect(screen.getByTestId('camera-error').textContent).toMatch(/counting ended early/)
  expect(screen.getByTestId('reps-value').textContent).toBe('2')
  expect(button('save-set').disabled).toBe(false)
})

test('the pose model failing mid-set with no reps goes back to Try again', async () => {
  await demoSet(0)
  cam.broken = true
  expect((await screen.findByTestId('camera-error')).textContent).toMatch(/No reps were counted/)
  expect(button('start-camera').textContent).toBe('Try again')
})

test('the count can be lowered but never raised above the camera’s; 0 reps can’t be saved', async () => {
  await demoSet(2)
  fireEvent.click(button('finish-set'))
  expect(button('reps-plus').disabled).toBe(true)
  fireEvent.click(button('reps-plus'))
  expect(screen.getByTestId('reps-value').textContent).toBe('2')
  fireEvent.click(button('reps-minus'))
  fireEvent.click(button('reps-minus'))
  expect(screen.getByTestId('reps-value').textContent).toBe('0')
  expect(button('reps-minus').disabled).toBe(true)
  expect(button('save-set').disabled).toBe(true)
  fireEvent.click(button('reps-plus'))
  fireEvent.click(button('save-set'))
  expect((await screen.findByTestId('set-note')).textContent).toMatch(/sent when you save/)
  const [set] = pendingSets(localDate())
  expect(set).toMatchObject({ reps: 1, method: 'camera', corrected: true, restSec: 0 })
  expect(set!.setId).toMatch(/^[0-9a-f-]{36}$/) // kept in the queue
  // The client never sends verified/points; the server decides them.
  for (const k of ['verified', 'points', 'trackingIssue']) expect(set).not.toHaveProperty(k)
  expect(screen.getByTestId('rest-timer')).toBeTruthy()
})

for (const wait of ['cameraWait', 'modelWait'] as const)
  test(`leaving during ${wait} turns the camera off and starts nothing`, async () => {
    configure({ reactStrictMode: true }) // as in main.tsx: effects run twice on mount
    try {
      let release!: () => void
      cam[wait] = new Promise<void>((r) => (release = r))
      renderAt('/live')
      fireEvent.click(await screen.findByTestId('start-camera'))
      await act(async () => {}) // reach the wait
      cleanup()
      const frames = cam.frames
      release()
      await waitFor(() => expect(cam.track.stop).toHaveBeenCalled())
      await new Promise((r) => setTimeout(r, 60)) // a few frames: no loop was started
      expect(cam.frames).toBe(frames)
      // The same screen opened again still works.
      const stops = cam.track.stop.mock.calls.length
      renderAt('/live')
      fireEvent.click(await screen.findByTestId('start-camera'))
      await screen.findByTestId('finish-set')
      expect(cam.track.stop).toHaveBeenCalledTimes(stops)
    } finally {
      configure({ reactStrictMode: false })
    }
  })

test('a set with no reps counted can only be discarded', async () => {
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('start-camera'))
  fireEvent.click(await screen.findByTestId('finish-set'))
  expect(button('save-set').disabled).toBe(true)
  expect(screen.queryByTestId('reps-plus')).toBeNull()
  expect(screen.getByText(/nothing to save/)).toBeTruthy()
  fireEvent.click(button('discard-set'))
  expect(screen.getByTestId('start-camera')).toBeTruthy()
  expect(pendingSets(localDate())).toEqual([])
})

test('the set timer counts up while the set runs', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'Date'] })
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  const timer = () => screen.getByTestId('live-timer-camera').textContent
  expect(timer()).toBe('0:00')
  act(() => vi.advanceTimersByTime(65_000))
  expect(timer()).toBe('1:05')
})

test('§14 steps 5–6: a camera set is Verified in the log; with a second person in view, Unverified and why', async () => {
  const api = await demoSet(3)
  fireEvent.click(button('finish-set'))
  expect(screen.getByTestId('set-verdict').dataset.issue).toBe('none')
  fireEvent.click(button('save-set'))
  await screen.findByText(/sent when you save/)
  cleanup()
  renderAt('/log', api)
  fireEvent.click(await screen.findByTestId('log-status-done'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  expect(screen.getAllByTestId('set-row').map((r) => r.dataset.verified)).toEqual(['true'])
  // Step 6: someone steps into view. The set posts straight to the saved session, unverified.
  cleanup()
  cam.people = 2
  await demoSet(2, api)
  // Let the camera see both people for a few frames: nothing interrupts the set.
  const seen = cam.frames
  await waitFor(() => expect(cam.frames).toBeGreaterThan(seen + 2))
  expect(screen.getByTestId('finish-set')).toBeTruthy()
  expect(screen.queryByText(/unverified/i)).toBeNull()
  fireEvent.click(button('finish-set'))
  expect(screen.getByTestId('set-verdict').dataset.issue).toBe('second_person')
  expect(screen.getByTestId('set-verdict').textContent).toMatch(/A second person was in view/)
  fireEvent.click(button('save-set'))
  await screen.findByText(/added to today’s log/)
  cleanup()
  renderAt('/log', api)
  await waitFor(() => expect(screen.getAllByTestId('set-row')).toHaveLength(2))
  const rows = screen.getAllByTestId('set-row')
  expect(rows[1]!.dataset.verified).toBe('false')
  expect(rows[1]!.textContent).toMatch(/Unverified: someone else was in view/)
})

test('demo mode: R counts reps to a low target', async () => {
  sessionStorage.setItem('arc:demo', '1')
  renderAt('/live')
  fireEvent.change(await screen.findByTestId('target-reps'), { target: { value: '3' } })
  fireEvent.click(screen.getByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  for (let i = 0; i < 3; i++) fireEvent.keyDown(window, { key: 'r' })
  expect(screen.getByTestId('rep-count').textContent).toBe('3')
  expect(screen.getByTestId('target-reached')).toBeTruthy()
})

test('outside demo mode R does nothing', async () => {
  renderAt('/live')
  fireEvent.click(await screen.findByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  fireEvent.keyDown(window, { key: 'r' })
  expect(screen.getByTestId('rep-count').textContent).toBe('0')
})

// --- Auto gym check-in when a workout starts (location read only on the start tap, spec §8) ---

/** Fake geolocation whose getCurrentPosition is a spy; 'denied' fails like a blocked prompt. */
function geoSpy(result: 'ok' | 'denied' = 'ok') {
  const getCurrentPosition = vi.fn((ok: PositionCallback, fail: PositionErrorCallback) =>
    result === 'denied'
      ? fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError)
      : ok({ coords: { latitude: 13.08, longitude: 80.27, accuracy: 20 } } as GeolocationPosition),
  )
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition },
    configurable: true,
  })
  return getCurrentPosition
}

/** Mock API whose user opted in to location and saved a gym. */
function gymApi() {
  const api = mockClient({ delayMs: 0 })
  const getProfile = api.getProfile.bind(api)
  api.getProfile = async () => ({ ...(await getProfile()), locationConsent: true, gymSaved: true })
  return api
}

const gymStatus = () => screen.findByTestId('gym-status')

test('gym check-in: consented + confirmed shows points and breakdown; the workout runs alongside', async () => {
  const geo = geoSpy()
  const api = gymApi()
  vi.spyOn(api, 'postCheckIn').mockResolvedValue(sampleCheckIn())
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  // The set doesn't wait for the check, which runs in parallel.
  await screen.findByTestId('finish-set')
  await waitFor(async () => expect((await gymStatus()).dataset.state).toBe('ok'))
  const status = (await gymStatus()).textContent
  expect(status).toMatch(/At your gym ✓ \+30 pts/)
  expect(status).toMatch(/Gym visit \+10 · Cold: feels like 4 °C \+15 · Early: before 8 am \+5/)
  expect(geo).toHaveBeenCalledTimes(1)
  expect(api.postCheckIn).toHaveBeenCalledWith({ lat: 13.08, lng: 80.27, accuracyM: 20 })
  // A second set on this screen doesn't read location again.
  fireEvent.click(screen.getByTestId('finish-set'))
  fireEvent.click(await screen.findByTestId('discard-set'))
  fireEvent.click(await screen.findByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  expect(geo).toHaveBeenCalledTimes(1)
})

test('gym check-in: outside the radius says how far, and the workout still counts', async () => {
  geoSpy()
  const api = gymApi()
  vi.spyOn(api, 'postCheckIn').mockResolvedValue({
    ...sampleCheckIn(),
    distanceM: 412.4,
    confirmed: false,
    notConfirmedReason: 'outside_radius',
    points: 0,
  })
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  await screen.findByTestId('finish-set')
  await waitFor(async () =>
    expect((await gymStatus()).textContent).toBe(
      'Not at your gym (412 m away) — workout still counts',
    ),
  )
  expect(localStorage.getItem(`arc:checkin:${localDate()}`)).toBeNull()
})

test('gym check-in: a geolocation error never blocks the set', async () => {
  geoSpy('denied')
  const api = gymApi()
  const post = vi.spyOn(api, 'postCheckIn')
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  await waitFor(async () =>
    expect((await gymStatus()).textContent).toBe('Location unavailable — workout still counts'),
  )
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(await screen.findByTestId('finish-set'))
  expect(await screen.findByTestId('save-set')).toBeTruthy()
})

test('gym check-in: no consent or no gym saved reads no location and links to Setup', async () => {
  const geo = geoSpy()
  const api = mockClient({ delayMs: 0 })
  const post = vi.spyOn(api, 'postCheckIn')
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  const link = await gymStatus()
  expect(link.textContent).toBe('Save your gym in Setup to verify visits')
  expect(link.getAttribute('href')).toBe('/setup')
  expect(geo).not.toHaveBeenCalled()
  expect(post).not.toHaveBeenCalled()
})

test('gym check-in: already checked in today skips the location read', async () => {
  const geo = geoSpy()
  const api = gymApi()
  const post = vi.spyOn(api, 'postCheckIn')
  localStorage.setItem(`arc:checkin:${localDate()}`, '1')
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  expect((await gymStatus()).textContent).toBe('Checked in today ✓')
  expect(geo).not.toHaveBeenCalled()
  expect(post).not.toHaveBeenCalled()
})

test('a confirmed check-in from the Check in screen is remembered for workout start', async () => {
  geoSpy()
  const api = gymApi()
  vi.spyOn(api, 'postCheckIn').mockResolvedValue(sampleCheckIn())
  renderAt('/checkin', api)
  fireEvent.click(screen.getByTestId('checkin-now'))
  await screen.findByTestId('checkin-result')
  expect(localStorage.getItem(`arc:checkin:${localDate()}`)).toBe('1')
})

test('gym check-in in demo mode uses the demo check-in, with no real geolocation', async () => {
  const geo = geoSpy()
  sessionStorage.setItem('arc:demo', '1')
  const api = demoClient({ delayMs: 0 })
  renderAt('/live', api)
  fireEvent.click(await screen.findByTestId('start-camera'))
  await waitFor(async () => expect((await gymStatus()).dataset.state).toBe('ok'))
  expect((await gymStatus()).textContent).toMatch(/At your gym ✓ \+\d+ pts/)
  expect(geo).not.toHaveBeenCalled()
  expect(localStorage.getItem(`arc:checkin:${localDate()}`)).toBeNull()
  sessionStorage.clear()
})
