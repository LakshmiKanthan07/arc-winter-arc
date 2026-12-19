// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import { sampleRecap } from '../api/sample'
import { shareText } from '../lib/recap'
import { renderAt } from '../test-utils'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

test('season totals and all five badges in contract order; locked ones say "Not yet"', async () => {
  renderAt('/recap')
  const hero = await screen.findByTestId('recap-hero')
  expect(hero.textContent).toMatch(/37sessions since/)
  const stats = screen.getByTestId('recap-stats').textContent
  expect(stats).toMatch(/37 of 44 \(84\.1%\)/)
  expect(stats).toMatch(/25 squats/)
  expect(stats).toMatch(/4 °C on/)
  const badges = within(screen.getByTestId('badges')).getAllByRole('listitem')
  expect(badges.map((b) => b.dataset.testid)).toEqual([
    'badge-first_session',
    'badge-first_verified_set',
    'badge-first_cold_checkin',
    'badge-four_week_streak',
    'badge-comeback',
  ])
  expect(screen.getByTestId('badge-four_week_streak').textContent).toMatch(
    /Four-week streakNot yet\./,
  )
  expect(document.body.textContent).not.toMatch(/fail|beat your/i)
})

test('a brand-new season shows the empty state with a way to log', async () => {
  const empty = {
    ...sampleRecap(),
    sessions: 0,
    checkIns: 0,
    badges: sampleRecap().badges.map((b) => ({ ...b, earnedOn: null })),
  }
  renderAt('/recap', mockClient({ delayMs: 0, recap: () => empty }))
  expect((await screen.findByTestId('empty')).textContent).toMatch(/fills in as you train/)
})

test('an API error shows the retry state', async () => {
  const api = mockClient({ delayMs: 0 })
  api.getRecap = () => Promise.reject(new Error('Profile required'))
  renderAt('/recap', api)
  expect(await screen.findByTestId('load-error')).toBeTruthy()
})

test('Share uses the Web Share API with only recap fields', async () => {
  const share = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { ...navigator, share })
  renderAt('/recap')
  fireEvent.click(await screen.findByTestId('recap-share'))
  await vi.waitFor(() => expect(share).toHaveBeenCalledOnce())
  const { text } = share.mock.calls[0]![0] as { text: string }
  expect(text).toBe(shareText(sampleRecap()))
  expect(text).toMatch(/37 sessions/)
  expect(text).not.toMatch(/risk|sleep|motivation|reason|@/i)
})

test('Progress links to the recap (no extra tab)', async () => {
  renderAt('/progress')
  expect((await screen.findByTestId('recap-link')).getAttribute('href')).toBe('/recap')
  expect(screen.queryByTestId('nav-recap')).toBeNull()
})
