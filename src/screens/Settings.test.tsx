// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import { renderAt } from '../test-utils'

afterEach(cleanup)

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

/** Mock API whose user has enrolled a face (the mock starts with none). */
async function enrolledApi() {
  const api = mockClient({ delayMs: 0 })
  await api.putProfile({ ...(await api.getProfile()), faceConsent: true })
  await api.enrollFace('ls-enrol')
  return api
}

test('remove face can be cancelled, and confirmed; the block then says no face is enrolled', async () => {
  const api = await enrolledApi()
  const del = vi.spyOn(api, 'deleteFace')
  renderAt('/settings', api)
  fireEvent.click(await screen.findByTestId('remove-face'))
  fireEvent.click(screen.getByText('Cancel'))
  expect(del).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('remove-face'))
  fireEvent.click(screen.getByTestId('remove-face-confirm'))
  expect((await screen.findByTestId('settings-message')).textContent).toMatch(/removed/)
  // Updated straight away, and still right after a reload.
  expect(screen.queryByTestId('remove-face')).toBeNull()
  expect(screen.getByTestId('face-not-enrolled')).toBeTruthy()
  cleanup()
  renderAt('/settings', api)
  expect(await screen.findByTestId('face-not-enrolled')).toBeTruthy()
  expect(screen.queryByTestId('remove-face')).toBeNull()
})

test('no face enrolled: no remove button, and a link to Setup instead', async () => {
  renderAt('/settings')
  const block = await screen.findByTestId('face-not-enrolled')
  expect(block.querySelector('a')?.getAttribute('href')).toBe('/setup')
  expect(screen.queryByTestId('remove-face')).toBeNull()
})

test('the profile load shows loading, then an error with retry', async () => {
  const api = mockClient({ delayMs: 0 })
  api.getProfile = () => Promise.reject(new Error('Network down'))
  renderAt('/settings', api)
  expect(screen.getByTestId('loading')).toBeTruthy()
  expect((await screen.findByRole('alert')).textContent).toMatch(/Network down/)
})
