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

test('remove face can be cancelled, and confirmed', async () => {
  const api = mockClient({ delayMs: 0 })
  const del = vi.spyOn(api, 'deleteFace')
  renderAt('/settings', api)
  fireEvent.click(screen.getByTestId('remove-face'))
  fireEvent.click(screen.getByText('Cancel'))
  expect(del).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('remove-face'))
  fireEvent.click(screen.getByTestId('remove-face-confirm'))
  expect((await screen.findByTestId('settings-message')).textContent).toMatch(/removed/)
})
