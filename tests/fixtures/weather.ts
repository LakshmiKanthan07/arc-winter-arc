// Mocked Open-Meteo `current` responses for Determination Score tests (spec §6.5, §13).
// Shape follows Open-Meteo /v1/forecast?current=apparent_temperature,rain. Sample data.

export interface OpenMeteoCurrent {
  current: { time: string; apparent_temperature: number; rain: number }
}

const reply = (feelsLikeC: number, rainMm = 0): OpenMeteoCurrent => ({
  current: { time: '2026-12-17T07:30', apparent_temperature: feelsLikeC, rain: rainMm },
})

/** Each band edge. Expected points assume after 8 am, no rain, under the weekly cap. */
export const WEATHER_BANDS = [
  { name: 'feels 9.9 °C (< 10 → +15)', response: reply(9.9), expectedPoints: 25 },
  { name: 'feels 10 °C (< 15 → +10)', response: reply(10), expectedPoints: 20 },
  { name: 'feels 14.9 °C (< 15 → +10)', response: reply(14.9), expectedPoints: 20 },
  { name: 'feels 15 °C (< 20 → +5)', response: reply(15), expectedPoints: 15 },
  { name: 'feels 19.9 °C (< 20 → +5)', response: reply(19.9), expectedPoints: 15 },
  { name: 'feels 20 °C (no bonus)', response: reply(20), expectedPoints: 10 },
] as const

/** 20 °C with rain → base 10 + rain 5. */
export const WEATHER_RAIN = { response: reply(20, 1.2), expectedPoints: 15 } as const

/** Weather service down: HTTP 503. Expected: base 10, weather unknown. */
export const WEATHER_DOWN = {
  status: 503,
  body: { error: true, reason: 'Service unavailable' },
} as const
