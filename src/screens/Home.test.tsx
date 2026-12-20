// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { mockClient } from '../api/client'
import { sampleSessions } from '../api/sample'
import type { Session } from '../api/types'
import { localDate } from '../forms/schemas'
import { renderAt } from '../test-utils'

afterEach(cleanup)

test('week strip marks today; feed shows minutes and hides empty stats on hand logs', async () => {
  // A hand log from before camera-only logging: still readable in history.
  const old: Session = {
    sessionId: 'old',
    date: localDate(),
    status: 'done',
    sleep: 7,
    durationSec: 0,
    method: 'manual',
    sets: [],
  }
  const api = mockClient({ delayMs: 0, sessions: [old, ...sampleSessions()] })
  renderAt('/', api)
  const today = await screen.findByTestId('week-today')
  expect(today.getAttribute('aria-current')).toBe('date')
  expect(today.textContent).toMatch(/today/)
  const [handLog] = await screen.findAllByTestId('feed-entry')
  expect(handLog!.textContent).toMatch(/Logged by hand/)
  expect(within(handLog!).queryByText('Reps')).toBeNull()
  expect(within(handLog!).queryByText('Time')).toBeNull()
  expect(screen.queryByText(/\d+:\d\d/)).toBeNull()
  expect(screen.getAllByText(/^\d+ min$|^\d+ h/).length).toBeGreaterThan(0)
})
