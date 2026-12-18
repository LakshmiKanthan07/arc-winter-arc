import { configure, render } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { AppRoutes, Providers } from './App'
import { mockClient, type ApiClient } from './api/client'
import { mockAuth, type AuthService, type User } from './auth/service'

// Lazy-loaded screens (Progress, LiveSet) can take >1 s to import when the whole suite runs.
configure({ asyncUtilTimeout: 5000 })

export function renderAt(
  path: string,
  api: ApiClient = mockClient({ delayMs: 0 }),
  user: User | null = { email: 'a@b.co', onboarded: true },
  auth: AuthService = mockAuth(),
) {
  render(
    <Providers api={api} auth={auth} user={user}>
      <MemoryRouter initialEntries={[path]}>
        <AppRoutes />
      </MemoryRouter>
    </Providers>,
  )
  return api
}

/** Stub navigator.geolocation with one fixed reading (or a denial). */
export function stubGeolocation(result: { accuracy: number } | 'denied') {
  const geo = {
    getCurrentPosition: (ok: PositionCallback, fail: PositionErrorCallback) =>
      result === 'denied'
        ? fail({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError)
        : ok({
            coords: { latitude: 13.08, longitude: 80.27, accuracy: result.accuracy },
          } as GeolocationPosition),
  }
  Object.defineProperty(navigator, 'geolocation', { value: geo, configurable: true })
}
