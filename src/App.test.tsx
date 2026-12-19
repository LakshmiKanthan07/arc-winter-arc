// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { AppRoutes, Providers } from './App'
import { mockClient, sampleInsights, UNAUTHORIZED_EVENT, type ApiClient } from './api/client'
import { mockAuth, type User } from './auth/service'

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
  fireEvent.change(await screen.findByTestId('auth-email'), { target: { value: 'not-an-email' } })
  fireEvent.click(screen.getByTestId('auth-submit'))
  expect((await screen.findByTestId('auth-error')).textContent).toMatch(/valid email/)
  fireEvent.change(screen.getByTestId('auth-email'), { target: { value: 'asha@example.com' } })
  fireEvent.change(screen.getByTestId('auth-password'), { target: { value: 'longenough' } })
  fireEvent.click(screen.getByTestId('auth-submit'))
  expect(await screen.findByTestId('onboarding-submit')).toBeTruthy()
})

test('onboarding blocks sessions/week above training days, then saves the plan', async () => {
  const api = mockClient({ delayMs: 0 })
  const putGoals = vi.spyOn(api, 'putGoals')
  renderAt('/onboarding', api, { email: 'a@b.co', onboarded: false })
  fireEvent.change(screen.getByTestId('onboarding-name'), { target: { value: 'Asha' } })
  fireEvent.change(screen.getByTestId('weekly-goal'), { target: { value: '5' } }) // 3 days preselected
  fireEvent.click(screen.getByTestId('onboarding-submit'))
  expect((await screen.findByTestId('plan-error-weeklyGoal')).textContent).toMatch(/training days/)
  expect(putGoals).not.toHaveBeenCalled()
  fireEvent.change(screen.getByTestId('weekly-goal'), { target: { value: '2' } })
  fireEvent.click(screen.getByTestId('onboarding-submit'))
  fireEvent.click(await screen.findByTestId('about-you-skip'))
  expect(await screen.findByTestId('setup-screen')).toBeTruthy()
  // §6.9: the plan replaces the daily goal; beginner starting reps, curls off by default.
  expect(putGoals).toHaveBeenCalledWith({
    weeklyGoal: 2,
    trainingDays: [1, 3, 5],
    plan: [
      { exercise: 'squat', sets: 3, reps: 8 },
      { exercise: 'pushup', sets: 3, reps: 5 },
    ],
  })
})

test('home shows loading, then risk, reasons, streak and suggestion; accept is saved', async () => {
  const api = mockClient({ delayMs: 0 })
  const respond = vi.spyOn(api, 'respondSuggestion')
  renderAt('/', api)
  // Insights and the session feed load separately.
  expect(screen.getAllByTestId('loading').length).toBeGreaterThan(0)
  expect((await screen.findByTestId('risk-level')).textContent).toBe('High risk')
  expect(screen.getByTestId('risk-reasons').textContent).toMatch(/in a row/)
  expect(screen.getByTestId('streak').textContent).toBe('0')
  expect(screen.getByTestId('suggestion').textContent).toMatch(/Try 2 a week/)
  expect(screen.getByTestId('risk-stats').textContent).toMatch(/1 of 8 done.*3 missed in a row/)
  expect(screen.getByTestId('weekly-goal').textContent).toMatch(/ of 4$/)
  fireEvent.click(screen.getByTestId('suggestion-accept'))
  expect((await screen.findByTestId('suggestion-response')).textContent).toMatch(/Accepted/)
  expect(respond).toHaveBeenCalledWith('sample-1', 'accepted')
  // The accepted 2-a-week target shows in the weekly goal right away.
  await waitFor(() => expect(screen.getByTestId('weekly-goal').textContent).toMatch(/ of 2$/))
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
    sleep: 5.5,
    reason: 'pain_injury',
    method: 'manual',
    sets: [],
  })
  expect(body.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  for (const k of ['userId', 'verified', 'points', 'riskLevel']) expect(body).not.toHaveProperty(k)
})

test('Cognito-style sign-up: email code step, then onboarding', async () => {
  const auth = mockAuth()
  const confirm = vi.fn(async () => {})
  auth.signUp = async () => ({ needsConfirmation: true })
  auth.confirmSignUp = confirm
  render(
    <Providers api={mockClient({ delayMs: 0 })} auth={auth} user={null}>
      <MemoryRouter initialEntries={['/auth']}>
        <AppRoutes />
      </MemoryRouter>
    </Providers>,
  )
  fireEvent.change(screen.getByTestId('auth-email'), { target: { value: 'asha@example.com' } })
  fireEvent.change(screen.getByTestId('auth-password'), { target: { value: 'longenough' } })
  fireEvent.click(screen.getByTestId('auth-submit'))
  fireEvent.change(await screen.findByTestId('auth-code'), { target: { value: '12' } })
  fireEvent.click(screen.getByTestId('auth-submit'))
  expect((await screen.findByTestId('auth-error')).textContent).toMatch(/6-digit/)
  fireEvent.change(screen.getByTestId('auth-code'), { target: { value: '123456' } })
  fireEvent.click(screen.getByTestId('auth-submit'))
  expect(await screen.findByTestId('onboarding-submit')).toBeTruthy()
  expect(confirm).toHaveBeenCalledWith('asha@example.com', '123456')
})

test('a restored session skips auth; a 401 from the API signs out', async () => {
  const auth = mockAuth()
  auth.currentUser = async () => ({ email: 'asha@example.com' })
  render(
    <Providers api={mockClient({ delayMs: 0 })} auth={auth} user={null}>
      <MemoryRouter initialEntries={['/']}>
        <AppRoutes />
      </MemoryRouter>
    </Providers>,
  )
  expect(await screen.findByTestId('home-screen')).toBeTruthy()
  window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
  expect(await screen.findByTestId('auth-submit')).toBeTruthy()
})
