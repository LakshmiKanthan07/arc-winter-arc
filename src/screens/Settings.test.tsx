// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import { mockAuth } from '../auth/service'
import { localDate } from '../forms/schemas'
import { addSet, pendingSets } from '../lib/todaySets'
import { renderAt } from '../test-utils'
import { addDays } from '../../shared/rules/dates'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

test('shows the signed-in email at once and the profile name when it loads', async () => {
  const api = mockClient({ delayMs: 0, demoName: 'Asha' })
  renderAt('/settings', api, { email: 'asha@example.com', onboarded: true })
  expect(screen.getByTestId('account-email').textContent).toBe('asha@example.com')
  expect((await screen.findByTestId('account-name')).textContent).toBe('Asha')
})

test('delete all asks for confirmation, calls DELETE /me, then signs out', async () => {
  const api = mockClient({ delayMs: 0 })
  const del = vi.spyOn(api, 'deleteMe')
  renderAt('/settings', api)
  fireEvent.click(screen.getByTestId('delete-all'))
  expect(del).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('delete-all-confirm'))
  expect(await screen.findByTestId('auth-submit')).toBeTruthy()
  expect(del).toHaveBeenCalledOnce()
})

test('the profile load shows loading, then an error with retry', async () => {
  const api = mockClient({ delayMs: 0 })
  api.getProfile = () => Promise.reject(new Error('Network down'))
  renderAt('/settings', api)
  // Three profile-backed cards (account, plan, About you), each with its own loading and error.
  expect(screen.getAllByTestId('loading')).toHaveLength(3)
  const alerts = await screen.findAllByRole('alert')
  expect(alerts).toHaveLength(3)
  expect(screen.getByTestId('account-email').textContent).toBe('a@b.co') // not from the API
  for (const a of alerts) expect(a.textContent).toMatch(/Network down/)
})

test('sign out in demo mode exits demo (clears the flag, full load of /auth?demo=0)', async () => {
  const original = window.location
  const assign = vi.fn()
  Object.defineProperty(window, 'location', { value: { ...original, assign }, configurable: true })
  sessionStorage.setItem('arc:demo', '1')
  const signOut = vi.fn()
  const auth = { ...mockAuth(), signOut }
  renderAt('/settings', undefined, undefined, auth)
  fireEvent.click(screen.getByTestId('sign-out'))
  await vi.waitFor(() => expect(assign).toHaveBeenCalledWith('/auth?demo=0'))
  expect(sessionStorage.getItem('arc:demo')).toBeNull()
  expect(signOut).not.toHaveBeenCalled()
  Object.defineProperty(window, 'location', { value: original, configurable: true })
})

const set = {
  exercise: 'squat' as const,
  reps: 10,
  durationSec: 40,
  restSec: 0,
  corrected: false,
  method: 'camera' as const,
}

test('sign out with nothing queued happens straight away', async () => {
  renderAt('/settings')
  fireEvent.click(screen.getByTestId('sign-out'))
  expect(await screen.findByTestId('auth-submit')).toBeTruthy()
})

test('sign out asks first when today or yesterday has unsaved sets, and can be cancelled', async () => {
  const api = mockClient({ delayMs: 0 })
  const today = localDate()
  await addSet(api, addDays(today, -1), set)
  const signOut = vi.fn(async () => {})
  renderAt('/settings', api, undefined, { ...mockAuth(), signOut })
  fireEvent.click(screen.getByTestId('sign-out'))
  expect(screen.getByText('You have 1 unsaved set. Sign out and lose it?')).toBeTruthy()
  fireEvent.click(screen.getByText('Cancel'))
  expect(signOut).not.toHaveBeenCalled()
  expect(pendingSets(addDays(today, -1))).toEqual([set])

  await addSet(api, today, set)
  await addSet(api, today, set)
  fireEvent.click(screen.getByTestId('sign-out'))
  expect(screen.getByText('You have 3 unsaved sets. Sign out and lose them?')).toBeTruthy()
  fireEvent.click(screen.getByTestId('sign-out-confirm'))
  expect(await screen.findByTestId('auth-submit')).toBeTruthy()
  expect(signOut).toHaveBeenCalledOnce()
  expect(pendingSets(today)).toEqual([])
})
