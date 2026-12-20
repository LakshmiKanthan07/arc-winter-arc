// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import { mockAuth } from '../auth/service'
import { renderAt } from '../test-utils'

afterEach(cleanup)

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
