// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ApiError, mockClient } from '../api/client'
import type { SetInput, WorkoutSet } from '../api/types'
import { localDate } from '../forms/schemas'
import { addSet, pendingSets } from '../lib/todaySets'
import { renderAt } from '../test-utils'
import { addDays } from '../../shared/rules/dates'

beforeEach(() => localStorage.clear())
afterEach(cleanup)

const set: SetInput = {
  exercise: 'squat',
  reps: 10,
  durationSec: 40,
  restSec: 0,
  corrected: false,
  method: 'camera',
}
const today = localDate()
const yesterday = addDays(today, -1)
const queue = (date: string, ...sets: object[]) =>
  localStorage.setItem(`arc:sets:${date}`, JSON.stringify(sets))
const submit = () => screen.getByTestId('log-submit') as HTMLButtonElement
const emptyApi = () => mockClient({ delayMs: 0, sessions: [] })

test('log yesterday: sends the sets queued yesterday and leaves today’s for today', async () => {
  queue(today, set)
  queue(yesterday, { ...set, reps: 8 })
  const api = emptyApi()
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  fireEvent.click(screen.getByTestId('log-day-yesterday'))
  expect(screen.getByText('Yesterday’s sets')).toBeTruthy()
  expect(screen.getByText(/Squats: 8 reps/)).toBeTruthy()
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(submit())
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ date: yesterday, sets: [{ ...set, reps: 8 }] })
  expect(pendingSets(yesterday)).toEqual([])
  expect(pendingSets(today)).toEqual([set])
})

test('done and shorter need a recorded set: Save is off and says why; skipped still works', async () => {
  const api = emptyApi()
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  for (const status of ['done', 'shorter']) {
    fireEvent.click(screen.getByTestId(`log-status-${status}`))
    expect(submit().disabled).toBe(true)
    const why = await screen.findByText(/need at least one set counted by the camera/)
    expect(why.querySelector('a')!.getAttribute('href')).toBe('/live')
  }
  fireEvent.click(screen.getByTestId('log-day-yesterday'))
  expect(screen.getByTestId('log-needs-set').textContent).toMatch(/only be logged as Skipped/)
  fireEvent.submit(submit().form!)
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('log-status-skipped'))
  expect(screen.queryByTestId('log-needs-set')).toBeNull()
  fireEvent.click(submit())
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ status: 'skipped', sets: [] })
})

test('a set queued by an old timer build does not unlock Done and is never sent', async () => {
  queue(today, { ...set, method: 'timer' })
  renderAt('/log', emptyApi())
  fireEvent.click(screen.getByTestId('log-status-done'))
  expect(submit().disabled).toBe(true)
  expect(screen.queryByTestId('set-row')).toBeNull()
})

test('skipping keeps recorded sets on the phone, and Done can send them later', async () => {
  queue(today, set)
  const api = emptyApi()
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  fireEvent.click(screen.getByTestId('log-status-skipped'))
  expect(screen.getByTestId('log-skip-keeps')).toBeTruthy()
  fireEvent.click(submit())
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0].sets).toEqual([])
  expect(pendingSets(today)).toEqual([set])
  fireEvent.click(screen.getByText('Log another'))
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(submit())
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[1]![0].sets).toEqual([set])
})

test('a day with a saved camera set can be updated without a new one, keeping its time', async () => {
  const api = emptyApi()
  const base = { date: today, status: 'done', sleep: 7, durationSec: 40, method: 'camera' } as const
  await api.postSession({ ...base, sets: [set] })
  const post = vi.spyOn(api, 'postSession')
  renderAt('/log', api)
  expect((await screen.findByTestId('log-already')).textContent).toMatch(/already logged today/)
  fireEvent.click(screen.getByTestId('log-status-shorter'))
  expect(submit().disabled).toBe(false)
  fireEvent.click(submit())
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ status: 'shorter', sets: [], durationSec: 40 })
  fireEvent.click(screen.getByText('Log another'))
  fireEvent.click(screen.getByTestId('log-day-yesterday'))
  await waitFor(() => expect(screen.queryByTestId('log-already')).toBeNull())
})

test('if saved sessions can’t load, the server decides and its camera_set_required message shows', async () => {
  const api = emptyApi()
  api.getSessions = () => Promise.reject(new Error('down'))
  api.postSession = () =>
    Promise.reject(new ApiError(400, 'camera_set_required', 'Count at least one set first.'))
  renderAt('/log', api)
  fireEvent.click(screen.getByTestId('log-status-done'))
  await waitFor(() => expect(submit().disabled).toBe(false))
  fireEvent.click(submit())
  expect((await screen.findByTestId('log-error')).textContent).toBe('Count at least one set first.')
})

test('older manual, timer and retired-reason sets stay readable', async () => {
  const old = (setId: string, extra: object) =>
    ({ ...set, setId, sessionId: 's', verified: false, ...extra }) as WorkoutSet
  const sets = [
    old('a', { method: 'manual' }),
    old('b', { method: 'timer' }),
    old('c', { unverifiedReason: 'retired_reason' }),
    old('d', {}),
    old('e', { unverifiedReason: 'second_person' }),
  ]
  const base = { date: today, status: 'done', sleep: 7, durationSec: 0, method: 'manual' } as const
  renderAt('/log', mockClient({ delayMs: 0, sessions: [{ ...base, sessionId: 's', sets }] }))
  const rows = await screen.findAllByTestId('set-row')
  expect(rows.map((r) => r.lastElementChild!.textContent)).toEqual([
    'Manual',
    'Timer',
    'Unverified: older check',
    'Unverified',
    'Unverified: someone else was in view',
  ])
})

test('a set saved whose reply was lost shows once, and saving the log again leaves one', async () => {
  const api = emptyApi()
  const first = { ...set, setId: crypto.randomUUID() }
  const lost = { ...set, reps: 8, setId: crypto.randomUUID() }
  const log = { status: 'done', sleep: 7, durationSec: 40, method: 'camera' } as const
  await api.postSession({ ...log, date: today, sets: [first] })
  localStorage.setItem(`arc:log:${today}`, JSON.stringify(log))
  // The server stores the set, then the connection drops.
  const real = api.postSession
  api.postSession = async (b) => {
    await real(b)
    throw new Error('connection lost')
  }
  expect(await addSet(api, today, lost)).toBe('queued')
  expect(pendingSets(today)).toEqual([lost])
  api.postSession = real
  const post = vi.spyOn(api, 'postSession')

  renderAt('/log', api)
  await screen.findByTestId('log-already')
  expect(screen.getAllByTestId('set-row')).toHaveLength(2)
  expect(screen.getByTestId('log-progress-squat').dataset.recorded).toBe('2')
  fireEvent.click(screen.getByTestId('log-status-done'))
  fireEvent.click(submit())
  await screen.findByTestId('log-saved')
  expect(post.mock.calls[0]![0]).toMatchObject({ durationSec: 80, sets: [lost] })
  expect(screen.getAllByTestId('set-row')).toHaveLength(2)
  expect(pendingSets(today)).toEqual([])
  const [session] = await api.getSessions()
  expect(session!.sets.map((x) => x.setId)).toEqual([first.setId, lost.setId])
  expect(session!.durationSec).toBe(80)
})
