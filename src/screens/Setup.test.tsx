// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { mockClient } from '../api/client'
import { renderAt, stubGeolocation } from '../test-utils'

afterEach(cleanup)

test('gym save is disabled until location opt-in; then saves the tapped position', async () => {
  stubGeolocation({ accuracy: 20 })
  const api = mockClient({ delayMs: 0 })
  const putGym = vi.spyOn(api, 'putGym')
  renderAt('/setup', api)
  const save = (await screen.findByTestId('gym-save')) as HTMLButtonElement
  expect(save.disabled).toBe(true)
  fireEvent.click(screen.getByTestId('consent-location-optin'))
  await waitFor(() => expect(save.disabled).toBe(false))
  fireEvent.click(save)
  expect((await screen.findByTestId('location-message')).textContent).toMatch(/Gym saved/)
  expect(putGym).toHaveBeenCalledWith({ lat: 13.08, lng: 80.27, accuracyM: 20 })
})

test('denied location shows a fallback message; face can be skipped', async () => {
  stubGeolocation('denied')
  renderAt('/setup')
  fireEvent.click(await screen.findByTestId('consent-location-optin'))
  await waitFor(() =>
    expect((screen.getByTestId('gym-save') as HTMLButtonElement).disabled).toBe(false),
  )
  fireEvent.click(screen.getByTestId('gym-save'))
  expect((await screen.findByTestId('location-message')).textContent).toMatch(/denied/)
  fireEvent.click(screen.getByTestId('consent-face-skip'))
  expect(screen.getByTestId('consent-face').textContent).toMatch(/Skipped/)
  fireEvent.click(screen.getByTestId('setup-done'))
  expect(await screen.findByTestId('home-screen')).toBeTruthy()
})

test('face enrol needs its own opt-in', async () => {
  const api = mockClient({ delayMs: 0 })
  const enrol = vi.spyOn(api, 'enrollFace')
  renderAt('/setup', api)
  expect(((await screen.findByTestId('face-enrol')) as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByTestId('consent-face-optin'))
  await waitFor(() =>
    expect((screen.getByTestId('face-enrol') as HTMLButtonElement).disabled).toBe(false),
  )
  fireEvent.click(screen.getByTestId('face-enrol'))
  expect((await screen.findByTestId('face-message')).textContent).toMatch(/enrolled/)
  expect(enrol).toHaveBeenCalledOnce()
})
