// @vitest-environment jsdom
// Spec §6.9: weekly plan (Settings, Live set) and the sets × reps daily log.
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import type { Plan } from '../api/types'
import { localDate } from '../forms/schemas'
import { mondayText, nextMonday } from '../lib/plan'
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

test('Log: no energy or motivation; planned rows prefilled; edit, add, remove; saves sets done', async () => {
  const api = mockClient({ delayMs: 0, plan: PLAN })
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  await screen.findAllByTestId('log-row-squat', {}, { timeout: 5000 })
  expect(screen.queryByTestId('log-energy')).toBeNull()
  expect(screen.queryByTestId('log-motivation')).toBeNull()
  expect(screen.getAllByTestId('log-row-squat')).toHaveLength(3)
  expect(screen.getAllByTestId('log-row-pushup')).toHaveLength(2)
  expect((screen.getByTestId('log-reps-squat-0') as HTMLInputElement).value).toBe('12')
  type('log-reps-squat-2', '9') // last set came up short
  fireEvent.click(screen.getByTestId('log-remove-pushup-1'))
  fireEvent.click(screen.getByTestId('log-add-pushup'))
  type('log-reps-pushup-1', '8')
  fireEvent.click(screen.getByTestId('log-status-shorter'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  const body = post.mock.calls[0]![0]
  expect(body).not.toHaveProperty('energy')
  expect(body).not.toHaveProperty('motivation')
  expect(body.sets.map((s) => `${s.exercise}:${s.reps}:${s.method}`)).toEqual([
    'squat:12:manual',
    'squat:12:manual',
    'squat:9:manual',
    'pushup:10:manual',
    'pushup:8:manual',
  ])
})

test('Log: skipped saves no sets; bad reps are explained', async () => {
  const api = mockClient({ delayMs: 0, plan: PLAN })
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  await screen.findAllByTestId('log-row-squat', {}, { timeout: 5000 })
  type('log-reps-squat-0', 'abc')
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(screen.getByTestId('log-submit'))
  expect(within(screen.getAllByTestId('log-row-squat')[0]!).getByText('Reps is 0–500')).toBeTruthy()
  expect(post).not.toHaveBeenCalled()
  type('log-reps-squat-0', '12')
  fireEvent.click(screen.getByTestId('log-status-skipped'))
  fireEvent.click(screen.getByTestId('log-submit'))
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0].sets).toEqual([])
})

test('Log: no plan yet says so and still lets you add sets', async () => {
  renderAt('/log', mockClient({ delayMs: 0 }))
  expect(await screen.findByTestId('plan-none', {}, { timeout: 5000 })).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-add-curl'))
  expect(screen.getAllByTestId('log-row-curl')).toHaveLength(1)
})

test('Log: a plan load error still lets you log', async () => {
  const api = mockClient({ delayMs: 0 })
  api.getProfile = () => Promise.reject(new Error('down'))
  renderAt('/log', api)
  expect(await screen.findByTestId('plan-load-error', {}, { timeout: 5000 })).toBeTruthy()
  expect(screen.getByText('Try again')).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-add-squat'))
  expect(screen.queryByText('Try again')).toBeNull() // a retry would wipe the added set
  expect(screen.getByTestId('log-submit')).toBeTruthy()
})

test('Log: rows wait for the saved sets, so a late load never wipes edits', async () => {
  const api = mockClient({ delayMs: 0, plan: PLAN })
  let release!: () => void
  const gate = new Promise<void>((r) => (release = r))
  const real = api.getSessions.bind(api)
  api.getSessions = async () => {
    await gate
    return real()
  }
  renderAt('/log', api)
  expect(await screen.findByTestId('plan-loading')).toBeTruthy()
  expect(screen.queryByTestId('log-add-squat')).toBeNull() // nothing to edit yet
  release()
  await screen.findAllByTestId('log-row-squat', {}, { timeout: 5000 })
  type('log-reps-squat-0', '7')
  await new Promise((r) => setTimeout(r, 20)) // any further load would land here
  expect((screen.getByTestId('log-reps-squat-0') as HTMLInputElement).value).toBe('7')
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
