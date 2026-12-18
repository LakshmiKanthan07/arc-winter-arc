import type { PositionInput } from '../api/types.tmp'

/** One position read, only when the user taps. No watchPosition, no history. */
export function getPosition(
  geo: Geolocation | undefined = navigator.geolocation,
): Promise<PositionInput> {
  return new Promise((resolve, reject) => {
    if (!geo) return reject(new Error('Location isn’t available on this device.'))
    geo.getCurrentPosition(
      (p) =>
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracyM: p.coords.accuracy }),
      (e) =>
        reject(
          new Error(
            e.code === e.PERMISSION_DENIED
              ? 'Location permission was denied. You can still log workouts by hand.'
              : 'Couldn’t get your location. Try again near a window or outside.',
          ),
        ),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    )
  })
}

/** Readable message for an API or device error. */
export function errorText(e: unknown, byCode: Record<string, string> = {}): string {
  const code = (e as { code?: unknown } | null)?.code
  if (typeof code === 'string' && byCode[code]) return byCode[code]
  return e instanceof Error ? e.message : 'Something went wrong'
}
