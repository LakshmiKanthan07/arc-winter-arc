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
  expect(screen.getByTestId('checkin-weather').textContent).toMatch(/Feels like 4 °C/)
  expect(screen.getByTestId('checkin-points').textContent).toBe('+30')
  const rows = screen.getByTestId('checkin-breakdown').textContent
  expect(rows).toMatch(/Gym visit\+10.*feels like 4 °C\+15.*before 8 am\+5.*Total\+30/)
  expect(rows).not.toMatch(/Rain/)
  expect(screen.getByTestId('checkin-cheer').textContent).toMatch(/4 °C/)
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

test('gym not set links to setup and says the workout still counts', async () => {
  stubGeolocation({ accuracy: 22 })
  const api = mockClient({ delayMs: 0 })
  vi.spyOn(api, 'postCheckIn').mockRejectedValue(new ApiError(409, 'gym_not_set', 'x'))
  renderAt('/checkin', api)
  fireEvent.click(screen.getByTestId('checkin-now'))
  const err = await screen.findByTestId('checkin-error')
  expect(err.textContent).toMatch(/Save your gym/)
  expect(err.textContent).toMatch(/still record and log/)
})
