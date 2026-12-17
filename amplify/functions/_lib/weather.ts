// Open-Meteo current weather (no key). Never throws: any failure → { ok: false } and the score uses base points.

export type Weather = { ok: true; feelsLikeC: number; rain: boolean } | { ok: false }

const TIMEOUT_MS = 2500

export const fetchWeather = async (
  lat: number,
  lng: number,
  fetchFn: typeof fetch = fetch,
): Promise<Weather> => {
  // ~1 km precision is plenty for weather and sends less location detail out.
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}&current=apparent_temperature,precipitation,rain`
  try {
    const res = await fetchFn(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    if (!res.ok) return { ok: false }
    const body = (await res.json()) as {
      current?: { apparent_temperature?: unknown; precipitation?: unknown; rain?: unknown }
    }
    const c = body.current
    if (typeof c?.apparent_temperature !== 'number') return { ok: false }
    const wet = (v: unknown) => typeof v === 'number' && v > 0
    return {
      ok: true,
      feelsLikeC: c.apparent_temperature,
      rain: wet(c.rain) || wet(c.precipitation),
    }
  } catch {
    return { ok: false }
  }
}
