import type { PositionInput } from '../api/types'

/** Our own cap: the browser's timeout only starts once the permission prompt is answered. */
export const POSITION_TIMEOUT_MS = 12_000
export const POSITION_TIMEOUT_TEXT =
  'Couldn’t get your location. Allow location for this site, or try again.'

/** One position read, only when the user taps. No watchPosition, no history. */
export function getPosition(
  geo: Geolocation | undefined = navigator.geolocation,
): Promise<PositionInput> {
  return new Promise((resolve, reject) => {
    if (!geo) return reject(new Error('Location isn’t available on this device.'))
    // A permission prompt left unanswered would otherwise keep "Checking…" up forever.
    const timer = setTimeout(() => reject(new Error(POSITION_TIMEOUT_TEXT)), POSITION_TIMEOUT_MS)
    geo.getCurrentPosition(
      (p) => {
        clearTimeout(timer)
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy })
      },
      (e) => {
        clearTimeout(timer)
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? 'Location permission was denied. You can still log workouts by hand.'
              : 'Couldn’t get your location. Try again near a window or outside.',
          ),
        )
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 0 },
    )
  })
}

/** Readable message for an API or device error. */
export function errorText(e: unknown, byCode: Record<string, string> = {}): string {
  const code = (e as { code?: unknown } | null)?.code
  if (typeof code === 'string' && byCode[code]) return byCode[code]
  return e instanceof Error ? e.message : 'Something went wrong'
}
