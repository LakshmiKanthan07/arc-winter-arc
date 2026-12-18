import { describe, expect, it, vi } from 'vitest'
import { fetchWeather } from './weather'

const reply = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body }) as Response)

describe('fetchWeather', () => {
  it('reads feels-like and rain from Open-Meteo current', async () => {
    const f = reply({ current: { apparent_temperature: 8.4, precipitation: 0, rain: 0.2 } })
    expect(await fetchWeather(13.08271, 80.27071, f)).toEqual({
      ok: true,
      feelsLikeC: 8.4,
      rain: true,
    })
    expect((f.mock.calls[0] as unknown[])[0]).toBe(
      'https://api.open-meteo.com/v1/forecast?latitude=13.08&longitude=80.27&current=apparent_temperature,precipitation,rain',
    )
  })
  it('dry weather → rain false', async () => {
    expect(
      await fetchWeather(
        1,
        2,
        reply({ current: { apparent_temperature: 20, precipitation: 0, rain: 0 } }),
      ),
    ).toEqual({
      ok: true,
      feelsLikeC: 20,
      rain: false,
    })
  })
  it.each([
    ['HTTP error', reply({}, false)],
    ['missing fields', reply({ current: {} })],
    ['network failure', vi.fn(async () => Promise.reject(new Error('down')))],
  ])('%s → ok: false', async (_l, f) => {
    expect(await fetchWeather(1, 2, f as unknown as typeof fetch)).toEqual({ ok: false })
  })
})
