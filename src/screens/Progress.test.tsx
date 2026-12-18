// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import type { Session } from '../api/types'
import { renderAt } from '../test-utils'

// Warm the lazy route chunk outside the 5 s test timeout (it is slow under a full parallel run).
beforeAll(() => import('./Progress'))
import { repsByWeek, usualDays } from '../lib/progress'

afterEach(cleanup)

const session = (date: string, reps: number, status: Session['status'] = 'done'): Session => ({
  sessionId: date,
  date,
  status,
  energy: 3,
  motivation: 3,
  sleep: 7,
  durationSec: 0,
  method: 'manual',
  livenessPassed: false,
  sets: [
    {
      setId: date,
      sessionId: date,
      exercise: 'squat',
      reps,
      durationSec: 0,
      restSec: 0,
      corrected: false,
      method: 'camera',
      verified: true,
    },
  ],
})

test('repsByWeek buckets sets into their week', () => {
  const rows = repsByWeek(
    ['2026-12-07', '2026-12-14'],
    [session('2026-12-08', 10), session('2026-12-13', 5), session('2026-12-14', 7)],
  )
  expect(rows.map((r) => r.squat)).toEqual([15, 7])
})

test('usualDays keeps weekdays trained in at least half the weeks; skipped days ignored', () => {
  // Mondays in 2 of 2 weeks, Wednesday in 1 of 2, a skipped Friday.
  const days = usualDays([
    session('2026-12-07', 1),
    session('2026-12-14', 1),
    session('2026-12-09', 1),
    session('2026-12-11', 1, 'skipped'),
  ])
  expect(days).toEqual([1, 3])
})

test('progress shows charts and best set from sample data', async () => {
  renderAt('/progress')
  expect(await screen.findByTestId('chart-consistency')).toBeTruthy()
  expect(screen.getByTestId('best-set').textContent).toMatch(/22 Squats/)
  expect(screen.getByTestId('what-changed').textContent).toMatch(/1 of 4/)
})

test('progress empty state when no sessions', async () => {
  const api = mockClient({ delayMs: 0 })
  vi.spyOn(api, 'getSessions').mockResolvedValue([])
  renderAt('/progress', api)
  expect(await screen.findByTestId('empty')).toBeTruthy()
})

test('each chart has a text alternative: a summary and a data table; the SVG is hidden', async () => {
  renderAt('/progress')
  const chart = await screen.findByTestId('chart-consistency')
  expect(within(chart).getByTestId('chart-summary').textContent).toMatch(/% of planned sessions/)
  expect(within(chart).getByRole('table', { name: /planned sessions done/i })).toBeTruthy()
  const reps = screen.getByTestId('chart-reps')
  expect(within(reps).getByRole('table', { name: /reps per exercise/i })).toBeTruthy()
  expect(
    reps.querySelector('[aria-hidden] .recharts-wrapper, [aria-hidden].recharts-wrapper'),
  ).toBeTruthy()
})
