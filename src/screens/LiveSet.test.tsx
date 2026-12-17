// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { localDate } from '../forms/schemas'
import { pendingSets } from '../lib/todaySets'
import { renderAt } from '../test-utils'

// No network in unit tests: the pose model never loads here.
vi.mock('../pose/camera', async (orig) => ({
  ...(await orig<typeof import('../pose/camera')>()),
  loadLandmarker: () => Promise.reject(new Error('offline in tests')),
}))

beforeEach(() => localStorage.clear())
afterEach(cleanup)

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
