// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { AppRoutes, Providers } from './App'
import { mockClient, sampleInsights, type ApiClient } from './api/client'
import { mockAuth, type User } from './auth/auth'

afterEach(cleanup)

function renderAt(
  path: string,
  api: ApiClient = mockClient({ delayMs: 0 }),
  user: User | null = { email: 'a@b.co', onboarded: true },
) {
  render(
    <Providers api={api} auth={mockAuth()} user={user}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </Providers>,
  )
  return api
}

test('signed-out user is sent to auth; sign up leads to onboarding', async () => {
  renderAt('/', undefined, null)
  fireEvent.change(screen.getByTestId('auth-email'), { target: { value: 'not-an-email' } })
  fireEvent.click(screen.getByTestId('auth-submit'))
  expect((await screen.findByTestId('auth-error')).textContent).toMatch(/valid email/)
  fireEvent.change(screen.getByTestId('auth-email'), { target: { value: 'asha@example.com' } })
  fireEvent.change(screen.getByTestId('auth-password'), { target: { value: 'longenough' } })
  fireEvent.click(screen.getByTestId('auth-submit'))
  expect(await screen.findByTestId('onboarding-submit')).toBeTruthy()
})

test('onboarding blocks a weekly goal above training days, then saves', async () => {
  const api = mockClient({ delayMs: 0 })
  const putGoals = vi.spyOn(api, 'putGoals')
  renderAt('/onboarding', api, { email: 'a@b.co', onboarded: false })
  fireEvent.change(screen.getByTestId('onboarding-name'), { target: { value: 'Asha' } })
  fireEvent.change(screen.getByTestId('weekly-goal'), { target: { value: '5' } }) // 3 days preselected
  fireEvent.click(screen.getByTestId('onboarding-submit'))
  expect((await screen.findByTestId('onboarding-error-weeklyGoal')).textContent).toMatch(
    /training days/,
  )
  expect(putGoals).not.toHaveBeenCalled()
  fireEvent.change(screen.getByTestId('weekly-goal'), { target: { value: '2' } })
  fireEvent.click(screen.getByTestId('onboarding-submit'))
  expect(await screen.findByTestId('home-screen')).toBeTruthy()
  expect(putGoals).toHaveBeenCalledWith({ weeklyGoal: 2, dailyGoal: 6, trainingDays: [1, 3, 5] })
})

test('home shows loading, then risk, reasons, streak and suggestion; accept is saved', async () => {
  const api = mockClient({ delayMs: 0 })
  const respond = vi.spyOn(api, 'respondSuggestion')
  renderAt('/', api)
  expect(screen.getByTestId('loading')).toBeTruthy()
  expect((await screen.findByTestId('risk-level')).textContent).toBe('High risk')
  expect(screen.getByTestId('risk-reasons').textContent).toMatch(/in a row/)
  expect(screen.getByTestId('streak').textContent).toBe('0')
  expect(screen.getByTestId('suggestion').textContent).toMatch(/to 2 sessions/)
  fireEvent.click(screen.getByTestId('suggestion-accept'))
  expect((await screen.findByTestId('suggestion-response')).textContent).toMatch(/Accepted/)
  expect(respond).toHaveBeenCalledWith('sample-1', 'accepted')
})

test('home shows an error with retry, and the insufficient-data empty state', async () => {
  let fail = true
  const api = mockClient({
    delayMs: 0,
    insights: () => {
      if (fail) throw new Error('offline')
      return {
        ...sampleInsights(),
        risk: { level: 'insufficient_data', reasons: [] },
        suggestion: null,
        week: undefined,
      }
    },
  })
  renderAt('/', api)
  expect((await screen.findByTestId('load-error')).textContent).toMatch(/offline/)
  fail = false
  fireEvent.click(screen.getByText('Try again'))
  expect((await screen.findByTestId('risk-level')).textContent).toBe('Not enough data yet')
  expect(screen.queryByTestId('suggestion')).toBeNull()
})

test('log workout: status required; then posts a manual session with no server-owned fields', async () => {
  const api = mockClient({ delayMs: 0 })
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  fireEvent.click(screen.getByTestId('log-submit'))
  expect(await screen.findByTestId('log-error-status')).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-status-shorter'))
  fireEvent.change(screen.getByTestId('log-sleep'), { target: { value: '5.5' } })
  fireEvent.change(screen.getByTestId('log-reason-preset'), { target: { value: 'pain_injury' } })
  expect(screen.getByTestId('pain-advice')).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-submit'))
  expect(await screen.findByTestId('log-saved')).toBeTruthy()
  await waitFor(() => expect(post).toHaveBeenCalledOnce())
  const body = post.mock.calls[0]![0]
  expect(body).toMatchObject({
    status: 'shorter',
    energy: 3,
    motivation: 3,
    sleep: 5.5,
    reason: 'pain_injury',
    method: 'manual',
    sets: [],
  })
  expect(body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  for (const k of ['userId', 'verified', 'points', 'riskLevel']) expect(body).not.toHaveProperty(k)
})
