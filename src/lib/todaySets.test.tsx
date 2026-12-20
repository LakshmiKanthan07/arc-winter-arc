// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import type { SetInput } from '../api/types'
import { localDate } from '../forms/schemas'
import { renderAt } from '../test-utils'
import {
  addSet,
  checkedInToday,
  clearLocal,
  markCheckedIn,
  markLogged,
  pendingSets,
  savedLog,
} from './todaySets'

const squat: SetInput = {
  exercise: 'squat',
  reps: 12,
  durationSec: 40,
  restSec: 0,
  corrected: false,
  method: 'camera',
}

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  sessionStorage.clear()
})

test('a set before any log is queued, then sent with the log and the queue cleared', async () => {
  const api = mockClient({ delayMs: 0 })
  const post = vi.spyOn(api, 'postSession')
  const today = localDate()
  expect(await addSet(api, today, squat)).toBe('queued')
  expect(post).not.toHaveBeenCalled()

  renderAt('/log', api)
  expect(await screen.findByText(/Squats: 12 reps/)).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ method: 'camera', durationSec: 40, sets: [squat] })
  expect(pendingSets(today)).toEqual([])
  expect(savedLog(today)).toMatchObject({ status: 'done' })
})

test('saving before the plan and sessions load still sends queued sets; the late load never undoes the save', async () => {
  const api = mockClient({ delayMs: 0 })
  const post = vi.spyOn(api, 'postSession')
  const today = localDate()
  await addSet(api, today, squat)
  const stale = await api.getSessions()
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  api.getSessions = () => gate.then(() => stale)

  renderAt('/log', api)
  expect(await screen.findByTestId('plan-loading')).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ method: 'camera', sets: [squat] })
  expect(pendingSets(today)).toEqual([])

  fireEvent.click(screen.getByText('Log another'))
  await act(async () => release()) // the list from before the save lands now
  expect(screen.getByTestId('log-already')).toBeTruthy()
  expect(screen.getAllByTestId('set-row')).toHaveLength(1) // the saved set is still shown
})

test('saving the instant loading ends still sends queued sets', async () => {
  const api = mockClient({ delayMs: 0 })
  const post = vi.spyOn(api, 'postSession')
  await addSet(api, localDate(), squat)
  let release!: () => void
  const gate = new Promise<never[]>((r) => (release = () => r([])))
  api.getSessions = () => gate
  renderAt('/log', api)
  expect(await screen.findByTestId('plan-loading')).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-status-done'))
  // Runs right after the commit that shows the plan, before passive effects.
  const seen = new MutationObserver(() => {
    if (screen.queryByTestId('plan-loading')) return
    seen.disconnect()
    screen.getByTestId('log-submit').click()
  })
  seen.observe(document.body, { childList: true, subtree: true })
  release()
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0].sets).toEqual([squat])
})

test('after the log exists, a new set is posted with the saved check-in, not defaults', async () => {
  const api = mockClient({ delayMs: 0 })
  const today = localDate()
  localStorage.setItem(
    `arc:log:${today}`,
    JSON.stringify({
      status: 'shorter',
      sleep: 6,
      durationSec: 0,
      method: 'manual',
    }),
  )
  const post = vi.spyOn(api, 'postSession')
  expect(await addSet(api, today, squat)).toBe('posted')
  expect(post).toHaveBeenCalledWith({
    status: 'shorter',
    sleep: 6,
    durationSec: 0,
    method: 'manual',
    date: today,
    sets: [squat],
  })
})

test('a failed append is kept in the queue', async () => {
  const api = mockClient({ delayMs: 0 })
  const today = localDate()
  localStorage.setItem(
    `arc:log:${today}`,
    JSON.stringify({
      status: 'done',
      sleep: 7,
      durationSec: 0,
      method: 'manual',
    }),
  )
  vi.spyOn(api, 'postSession').mockRejectedValue(new Error('offline'))
  expect(await addSet(api, today, squat)).toBe('queued')
  expect(pendingSets(today)).toEqual([squat])
})

test('sets queued by older builds: timer, manual and 0-rep ones are left out, old fields stripped', () => {
  const day = '2026-12-19'
  const old = [
    { ...squat, method: 'timer' },
    { ...squat, method: 'manual' },
    { ...squat, reps: 0 },
    { ...squat, fromAnOldBuild: 'x' },
    null,
  ]
  localStorage.setItem(`arc:sets:${day}`, JSON.stringify(old))
  expect(pendingSets(day)).toEqual([squat])
  localStorage.setItem(`arc:sets:${day}`, '{"not":"a list"}')
  expect(pendingSets(day)).toEqual([])
})

test('a set recorded while a save is in flight stays queued', async () => {
  const day = localDate()
  const api = mockClient({ delayMs: 0 })
  await addSet(api, day, squat)
  await addSet(api, day, { ...squat, reps: 9 }) // finished after the save was sent
  markLogged(day, { status: 'done', sleep: 7, durationSec: 40, method: 'camera' }, 1)
  expect(pendingSets(day)).toEqual([{ ...squat, reps: 9 }])
})

test('a set on a day logged as skipped waits for the user to pick Done or Shorter', async () => {
  const day = localDate()
  const api = mockClient({ delayMs: 0 })
  const post = vi.spyOn(api, 'postSession')
  markLogged(day, { status: 'skipped', sleep: 7, durationSec: 0, method: 'manual' }, 0)
  expect(await addSet(api, day, squat)).toBe('queued')
  expect(post).not.toHaveBeenCalled()
})

test('demo mode and a real account never see each other’s sets, log or check-in', async () => {
  const day = localDate()
  const api = mockClient({ delayMs: 0 })
  const log = { status: 'done' as const, sleep: 7, durationSec: 0, method: 'camera' as const }
  const demo = (on: boolean) =>
    on ? sessionStorage.setItem('arc:demo', '1') : sessionStorage.removeItem('arc:demo')
  for (const from of [true, false]) {
    localStorage.clear()
    demo(from)
    await addSet(api, day, squat)
    markLogged(day, log, 0)
    markCheckedIn(day)
    demo(!from)
    expect([pendingSets(day), savedLog(day), checkedInToday(day)]).toEqual([[], null, false])
    demo(from)
    expect([pendingSets(day), savedLog(day), checkedInToday(day)]).toEqual([[squat], log, true])
  }
  // Real data is in place now: wiping the demo keeps it, a real sign-out clears both.
  demo(true)
  await addSet(api, day, squat)
  clearLocal()
  expect(pendingSets(day)).toEqual([])
  await addSet(api, day, squat)
  demo(false)
  expect(pendingSets(day)).toEqual([squat])
  clearLocal()
  expect(Object.keys(localStorage)).toEqual([])
})

test('a set added after the log is saved adds to the day’s time', async () => {
  const day = localDate()
  const api = mockClient({ delayMs: 0, sessions: [] })
  const log = { status: 'done' as const, sleep: 7, durationSec: 40, method: 'camera' as const }
  await api.postSession({ ...log, date: day, sets: [squat] })
  markLogged(day, log, 0)
  expect(await addSet(api, day, { ...squat, durationSec: 30, restSec: 60 })).toBe('posted')
  expect((await api.getSessions())[0]).toMatchObject({ durationSec: 130 })
})
