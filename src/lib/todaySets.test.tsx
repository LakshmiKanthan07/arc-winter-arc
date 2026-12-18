// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import type { SetInput } from '../api/types.tmp'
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
  expect(screen.getByTestId('log-sets').textContent).toMatch(/Squats: 12 reps/)
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ method: 'camera', durationSec: 40, sets: [squat] })
  expect(pendingSets(today)).toEqual([])
  expect(savedLog(today)).toMatchObject({ status: 'done', energy: 3 })
})

test('after the log exists, a new set is posted with the saved check-in, not defaults', async () => {
  const api = mockClient({ delayMs: 0 })
  const today = localDate()
  localStorage.setItem(
    `arc:log:${today}`,
    JSON.stringify({
      status: 'shorter',
      energy: 2,
      motivation: 4,
      sleep: 6,
      durationSec: 0,
      method: 'manual',
    }),
  )
  const post = vi.spyOn(api, 'postSession')
  expect(await addSet(api, today, squat)).toBe('posted')
  expect(post).toHaveBeenCalledWith({
    status: 'shorter',
    energy: 2,
    motivation: 4,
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
      energy: 3,
      motivation: 3,
      sleep: 7,
      durationSec: 0,
      method: 'manual',
    }),
  )
  vi.spyOn(api, 'postSession').mockRejectedValue(new Error('offline'))
  expect(await addSet(api, today, squat)).toBe('queued')
  expect(pendingSets(today)).toEqual([squat])
})
