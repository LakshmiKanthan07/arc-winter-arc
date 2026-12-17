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
