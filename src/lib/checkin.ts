import type { CheckIn } from '../api/types'
import { isDemo } from '../demo'
import { localDate } from '../forms/schemas'
import { markCheckedIn } from './todaySets'

/** Remember today's confirmed visit so a workout start doesn't read location again. Demo data stays in memory. */
export function rememberCheckIn(r: CheckIn) {
  if (isDemo()) return
  if (r.confirmed || r.notConfirmedReason === 'already_checked_in_today') markCheckedIn(localDate())
}

export const feelsLike = (r: CheckIn) =>
  r.weather.status === 'ok' && r.weather.feelsLikeC !== null
    ? Math.round(r.weather.feelsLikeC)
    : null

/** The server's points breakdown as labelled rows (only the parts that scored). */
export function pointRows(r: CheckIn) {
  const b = r.breakdown
  const feels = feelsLike(r)
  return [
    { label: 'Gym visit', pts: b.base },
    { label: feels !== null ? `Cold: feels like ${feels} °C` : 'Cold', pts: b.cold },
    { label: 'Early: before 8 am', pts: b.early },
    { label: 'Rain', pts: b.rain },
  ].filter((row) => row.pts > 0)
}
