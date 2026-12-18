// Winter Determination Score (spec §6.5). Rules, not AI.

export interface TemperatureBand {
  /** Bonus applies when feels-like is strictly below this (°C). */
  belowC: number
  bonus: number
}

/** Coldest band first; only the first matching band applies. Tune per city. */
export const DEFAULT_BANDS: TemperatureBand[] = [
  { belowC: 10, bonus: 15 },
  { belowC: 15, bonus: 10 },
  { belowC: 20, bonus: 5 },
]

export const BASE_POINTS = 10
export const EARLY_BONUS = 5
export const EARLY_BEFORE_HOUR = 8
export const RAIN_BONUS = 5

export interface ScoreOptions {
  bands?: TemperatureBand[]
  /**
   * Open spec question: with the weather down, does the before-8am bonus still apply
   * ("award the base 10 points")? Default true (time isn't weather). Isolated here until decided.
   */
  earlyBonusWhenWeatherUnknown?: boolean
}

export interface ScoreInput {
  feelsLikeC: number | null
  rain: boolean | null
  /** 0–23 in the user's timezone. */
  localHour: number
  weatherOk: boolean
  /** Confirmed check-ins already earning points earlier this week (Mon–Sun). */
  confirmedThisWeekBefore: number
  weeklyGoal: number
}

export interface ScoreBreakdown {
  base: number
  cold: number
  early: number
  rain: number
  cappedOut: boolean
}

export const determinationPoints = (
  s: ScoreInput,
  opts: ScoreOptions = {},
): { points: number; weatherUnknown: boolean; breakdown: ScoreBreakdown } => {
  const weatherUnknown = !s.weatherOk
  if (s.confirmedThisWeekBefore >= s.weeklyGoal)
    return {
      points: 0,
      weatherUnknown,
      breakdown: { base: 0, cold: 0, early: 0, rain: 0, cappedOut: true },
    }

  const bands = opts.bands ?? DEFAULT_BANDS
  const cold =
    s.weatherOk && s.feelsLikeC !== null
      ? (bands.find((b) => s.feelsLikeC! < b.belowC)?.bonus ?? 0)
      : 0
  const earlyAllowed = s.weatherOk || (opts.earlyBonusWhenWeatherUnknown ?? true)
  const early = earlyAllowed && s.localHour < EARLY_BEFORE_HOUR ? EARLY_BONUS : 0
  const rain = s.weatherOk && s.rain === true ? RAIN_BONUS : 0
  const breakdown = { base: BASE_POINTS, cold, early, rain, cappedOut: false }
  return { points: BASE_POINTS + cold + early + rain, weatherUnknown, breakdown }
}
