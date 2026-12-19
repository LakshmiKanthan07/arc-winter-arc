// Local-date helpers. Dates are YYYY-MM-DD strings in the user's IANA timezone.

/** Today's date in `timeZone` (en-CA formats as YYYY-MM-DD). */
export const localDate = (timeZone: string, at: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(at)

/** Calendar arithmetic on a YYYY-MM-DD string (UTC math, so no DST drift). */
export const addDays = (date: string, days: number): string => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

/** Hour of day 0–23 in `timeZone`. */
export const localHour = (timeZone: string, at: Date = new Date()): number =>
  Number(
    new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(at),
  )

/** Monday of the week containing `date` (weeks run Mon–Sun). */
export const weekStart = (date: string): string => {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay() // 0 = Sunday
  return addDays(date, -((dow + 6) % 7))
}

/** The Monday after `date` (a Monday gives the following one): when a plan change starts (§6.9). */
export const nextMonday = (date: string): string => addDays(weekStart(date), 7)

/** 0 = Sunday … 6 = Saturday for a YYYY-MM-DD date. */
export const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay()
