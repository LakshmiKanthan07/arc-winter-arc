// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import type { SetInput } from '../api/types'
import { localDate } from '../forms/schemas'
import { renderAt } from '../test-utils'
import { addSet, pendingSets, savedLog } from './todaySets'

const squat: SetInput = {
  exercise: 'squat',
  reps: 12,
  durationSec: 40,
  restSec: 0,
  corrected: false,
  method: 'camera',
}

beforeEach(() => localStorage.clear())
afterEach(cleanup)

test('a set before any log is queued, then sent with the log and the queue cleared', async () => {
  const api = mockClient({ delayMs: 0 })
  const post = vi.spyOn(api, 'postSession')
  const today = localDate()
  expect(await addSet(api, today, squat)).toBe('queued')
  expect(post).not.toHaveBeenCalled()

  renderAt('/log', api)
  expect(await screen.findByText(/Squats: 12 reps/)).toBeTruthy() // rows build after loading
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ method: 'camera', durationSec: 40, sets: [squat] })
  expect(pendingSets(today)).toEqual([])
  expect(savedLog(today)).toMatchObject({ status: 'done' })
})

test('saving before the plan and sessions load still sends queued sets; the late load keeps edits', async () => {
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
  fireEvent.click(await screen.findByTestId('log-add-curl'))
  await act(async () => release()) // the list from before the save lands now
  expect(screen.getByTestId('log-already')).toBeTruthy()
  expect(screen.getAllByTestId('log-row-curl')).toHaveLength(1)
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
