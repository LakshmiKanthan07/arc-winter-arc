// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { ApiError, mockClient } from '../api/client'
import { sampleCheckIn } from '../api/sample'
import { renderAt, stubGeolocation } from '../test-utils'

afterEach(cleanup)

test('confirmed check-in shows distance, weather and server points', async () => {
  stubGeolocation({ accuracy: 22 })
  const api = mockClient({ delayMs: 0 })
  vi.spyOn(api, 'postCheckIn').mockResolvedValue(sampleCheckIn())
  renderAt('/checkin', api)
  fireEvent.click(screen.getByTestId('checkin-now'))
  const result = await screen.findByTestId('checkin-result')
  expect(result.dataset.confirmed).toBe('true')
  expect(screen.getByTestId('checkin-distance').textContent).toBe('31 m')
  expect(screen.getByTestId('checkin-weather').textContent).toMatch(/Feels like 9 °C/)
  expect(screen.getByTestId('checkin-points').textContent).toBe('+30')
})

test('not confirmed shows the reason and zero points', async () => {
  stubGeolocation({ accuracy: 22 })
  const api = mockClient({ delayMs: 0 })
  vi.spyOn(api, 'postCheckIn').mockResolvedValue({
    ...sampleCheckIn(),
    distanceM: 151,
    confirmed: false,
    notConfirmedReason: 'outside_radius',
    weather: { status: 'skipped', feelsLikeC: null, rain: null },
    points: 0,
  })
  renderAt('/checkin', api)
  fireEvent.click(screen.getByTestId('checkin-now'))
  expect((await screen.findByTestId('checkin-result')).textContent).toMatch(/outside your gym/)
  expect(screen.getByTestId('checkin-points').textContent).toBe('+0')
})

test('gym not set links to setup and keeps manual logging', async () => {
  stubGeolocation({ accuracy: 22 })
  const api = mockClient({ delayMs: 0 })
  vi.spyOn(api, 'postCheckIn').mockRejectedValue(new ApiError(409, 'gym_not_set', 'x'))
  renderAt('/checkin', api)
  fireEvent.click(screen.getByTestId('checkin-now'))
  const err = await screen.findByTestId('checkin-error')
  expect(err.textContent).toMatch(/Save your gym/)
  expect(err.textContent).toMatch(/by hand/)
})
