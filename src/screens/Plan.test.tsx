// @vitest-environment jsdom
// Spec §6.9: weekly plan (Settings, Live set) and the sets × reps daily log.
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import type { Plan } from '../api/types'
import { localDate } from '../forms/schemas'
import { mondayText, nextMonday } from '../lib/plan'
import { addSet } from '../lib/todaySets'
import { renderAt } from '../test-utils'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

const PLAN: Plan = {
  weeklyGoal: 3,
  trainingDays: [1, 3, 5],
  plan: [
    { exercise: 'squat', sets: 3, reps: 12 },
    { exercise: 'pushup', sets: 2, reps: 10 },
  ],
  effectiveFrom: '2026-12-01',
}
const type = (id: string, value: string) =>
  fireEvent.change(screen.getByTestId(id), { target: { value } })

test('Settings: an edit is pending until next Monday, can be re-edited and cancelled', async () => {
  const api = mockClient({ delayMs: 0, plan: PLAN })
  const put = vi.spyOn(api, 'putGoals')
  renderAt('/settings', api)
  expect((await screen.findByTestId('plan-current')).textContent).toMatch(/Squats 3 × 12/)
  fireEvent.click(screen.getByTestId('plan-edit'))
  type('plan-reps-squat', '15')
  fireEvent.click(screen.getByTestId('plan-save'))
  const pending = await screen.findByTestId('plan-pending')
  const monday = mondayText(nextMonday(localDate()))
  expect(pending.textContent).toContain(`Your new plan starts ${monday}. This week stays as it is.`)
  expect(pending.textContent).toMatch(/Squats 3 × 15/)
  expect(screen.getByTestId('plan-current').textContent).toMatch(/Squats 3 × 12/) // this week
  // Editing again starts from the pending plan and replaces it.
  fireEvent.click(screen.getByTestId('plan-edit'))
  expect((screen.getByTestId('plan-reps-squat') as HTMLInputElement).value).toBe('15')
  type('plan-sets-pushup', '4')
  fireEvent.click(screen.getByTestId('plan-save'))
  expect((await screen.findByTestId('plan-pending-summary')).textContent).toMatch(/Push-ups 4 × 10/)
  expect(put).toHaveBeenCalledTimes(2)
  fireEvent.click(screen.getByTestId('plan-cancel-pending'))
  expect((await screen.findByTestId('plan-message')).textContent).toMatch(/cancelled/)
  expect(screen.queryByTestId('plan-pending')).toBeNull()
  expect((await api.getProfile()).pendingGoal).toBeNull()
})

test('Settings: invalid plan shows field errors and saves nothing', async () => {
  const api = mockClient({ delayMs: 0, plan: PLAN })
  const put = vi.spyOn(api, 'putGoals')
  renderAt('/settings', api)
  fireEvent.click(await screen.findByTestId('plan-edit'))
  type('plan-sets-squat', '11')
  fireEvent.click(screen.getByTestId('plan-save'))
  expect(screen.getByTestId('plan-error-sets-squat').textContent).toBe('Sets is 1–10')
  expect(put).not.toHaveBeenCalled()
})

test('Log: the plan shows as progress, with nothing to type in and nothing prefilled', async () => {
  const api = mockClient({ delayMs: 0, plan: PLAN })
  await addSet(api, localDate(), {
    exercise: 'squat',
    reps: 12,
    durationSec: 40,
    restSec: 0,
    corrected: false,
    method: 'camera',
  })
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  expect((await screen.findByTestId('log-progress-pushup')).textContent).toBe(
    'Push-ups: 0 of 2 sets recorded',
  )
  expect(screen.getByTestId('log-progress-squat').textContent).toBe('Squats: 1 of 3 sets recorded')
  expect(screen.getByTestId('log-record').getAttribute('href')).toBe('/live')
  expect(screen.getByTestId('log-sets').querySelectorAll('input, button')).toHaveLength(0)
  fireEvent.click(screen.getByTestId('log-status-shorter'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  const body = post.mock.calls[0]![0]
  expect(body).not.toHaveProperty('energy')
  expect(body).not.toHaveProperty('motivation')
  expect(body.sets.map((x) => `${x.exercise}:${x.reps}:${x.method}`)).toEqual(['squat:12:camera'])
})

test('Log: no plan yet says so', async () => {
  renderAt('/log', mockClient({ delayMs: 0 }))
  expect(await screen.findByTestId('plan-none', {}, { timeout: 5000 })).toBeTruthy()
})

test('Log: a plan load error offers a retry and still lets you log', async () => {
  const api = mockClient({ delayMs: 0, plan: PLAN })
  const real = api.getProfile
  api.getProfile = () => Promise.reject(new Error('down'))
  renderAt('/log', api)
  expect(await screen.findByTestId('plan-load-error', {}, { timeout: 5000 })).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-status-skipped'))
  expect((screen.getByTestId('log-submit') as HTMLButtonElement).disabled).toBe(false)
  api.getProfile = real
  fireEvent.click(screen.getByText('Try again'))
  expect(await screen.findByTestId('log-progress-squat')).toBeTruthy()
})

test('Live set: the target is the planned reps; outside the plan, the level suggestion', async () => {
  const api = mockClient({ delayMs: 0, plan: PLAN, body: { fitnessLevel: 'advanced' } })
  renderAt('/live', api)
  const t = (await screen.findByTestId('target-reps')) as HTMLInputElement
  await vi.waitFor(() => expect(t.value).toBe('12'))
  expect(screen.getByTestId('target-suggested').textContent).toMatch(/From your plan/)
  fireEvent.click(screen.getByTestId('exercise-curl')) // not in the plan
  expect(t.value).toBe('15')
  type('target-reps', '6')
  expect(t.value).toBe('6')
})
