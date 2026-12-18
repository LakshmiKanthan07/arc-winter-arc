// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import { localDate } from '../forms/schemas'
import { renderAt } from '../test-utils'
import { addDays } from '../../shared/rules/dates'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

const queuedSet = {
  exercise: 'squat',
  reps: 10,
  durationSec: 40,
  restSec: 0,
  method: 'camera',
  livenessSessionId: undefined,
}

test('log yesterday: posts yesterday’s date and leaves today’s queued sets for today', async () => {
  const today = localDate()
  localStorage.setItem(`arc:sets:${today}`, JSON.stringify([queuedSet]))
  const api = mockClient({ delayMs: 0 })
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  fireEvent.click(screen.getByTestId('log-day-yesterday'))
  expect(screen.getByText('Yesterday’s sets')).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ date: addDays(today, -1), sets: [] })
  expect(JSON.parse(localStorage.getItem(`arc:sets:${today}`)!)).toHaveLength(1)
})

test('says when the chosen day is already logged', async () => {
  const api = mockClient({ delayMs: 0 })
  const today = localDate()
  await api.postSession({
    date: today,
    status: 'done',
    energy: 3,
    motivation: 3,
    sleep: 7,
    durationSec: 0,
    method: 'manual',
    sets: [],
  })
  renderAt('/log', api)
  expect((await screen.findByTestId('log-already')).textContent).toMatch(/already logged today/)
  fireEvent.click(screen.getByTestId('log-day-yesterday'))
  await waitFor(() => expect(screen.queryByTestId('log-already')).toBeNull())
})
