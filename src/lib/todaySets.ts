import type { ApiClient } from '../api/client'
import type { NewSession, SetInput } from '../api/types'

// Per-device queue of finished sets, keyed by local date, so F13 survives a reload.
// Agreed with backend-api: POST /sessions needs the check-in fields, so sets wait here until
// a log exists, and afterwards are appended by re-posting the user's own saved check-in.
// No video, images or location here: only counts and durations.

type CheckInFields = Omit<NewSession, 'sets' | 'date'>

const key = (kind: 'sets' | 'log' | 'liveness' | 'checkin', date: string) => `arc:${kind}:${date}`

function read<T>(k: string): T | null {
  try {
    const raw = localStorage.getItem(k)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(k: string, v: unknown | null) {
  try {
    if (v === null) localStorage.removeItem(k)
    else localStorage.setItem(k, JSON.stringify(v))
  } catch {
    // Storage blocked (private mode): the queue lives only for this page.
  }
}

export const pendingSets = (date: string) => read<SetInput[]>(key('sets', date)) ?? []
export const savedLog = (date: string) => read<CheckInFields>(key('log', date))

/** After a successful POST /sessions with the check-in: remember it and clear the queue. */
export function markLogged(date: string, log: CheckInFields) {
  write(key('log', date), log)
  write(key('sets', date), null)
}

/**
 * Add a finished set. If today's log already exists, post it straight away with the saved
 * check-in (server appends sets); otherwise queue it for the Log form. Returns where it went.
 */
export async function addSet(
  api: ApiClient,
  date: string,
  set: SetInput,
): Promise<'posted' | 'queued'> {
  const stored = savedLog(date)
  if (stored) {
    // A log saved before §6.9 may still carry energy/motivation; the API no longer takes them.
    const {
      energy: _e,
      motivation: _m,
      ...log
    } = stored as CheckInFields & {
      energy?: number
      motivation?: number
    }
    try {
      await api.postSession({ ...log, date, sets: [set] })
      return 'posted'
    } catch {
      // Offline or server error: keep it so the next log save sends it.
    }
  }
  write(key('sets', date), [...pendingSets(date), set])
  return 'queued'
}

/** Workout-start liveness runs once per day (spec §6.6); pass or fail, it isn't repeated. */
export const livenessDone = (date: string) => localStorage.getItem(key('liveness', date)) !== null
export const markLiveness = (date: string) => localStorage.setItem(key('liveness', date), '1')

/** A confirmed gym check-in today, so starting a workout doesn't read location again. */
export const checkedInToday = (date: string) => localStorage.getItem(key('checkin', date)) !== null
export const markCheckedIn = (date: string) => localStorage.setItem(key('checkin', date), '1')

/** Wipe every ARC key on this device (used by "Delete all my data" and sign-out). */
export function clearLocal() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('arc:')) localStorage.removeItem(k)
  } catch {
    // Storage blocked: nothing stored.
  }
}
