import { z } from 'zod'
import type { ApiClient } from '../api/client'
import type { NewSession, SetInput } from '../api/types'
import { isDemo } from '../demo'
import { SetInput as SetSchema } from '../../shared/types'

// Per-device queue of finished sets, keyed by local date, so F13 survives a reload.
// Agreed with backend-api: POST /sessions needs the check-in fields, so sets wait here until
// a log exists, and afterwards are appended by re-posting the user's own saved check-in.
// No video, images or location here: only counts and durations.

type CheckInFields = Omit<NewSession, 'sets' | 'date'>

// Demo mode has its own names, so sample sets never reach a real account or the other way round.
const prefix = () => (isDemo() ? 'arc:demo:' : 'arc:')
const key = (kind: 'sets' | 'log' | 'checkin', date: string) => `${prefix()}${kind}:${date}`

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

// Builds before camera-only logging also queued timer/manual and 0-rep sets, and extra fields.
// The API rejects those, so they are left out and unknown fields are stripped.
const QueuedSet = z.object(SetSchema.shape)

export function pendingSets(date: string): SetInput[] {
  const raw = read<unknown>(key('sets', date))
  if (!Array.isArray(raw)) return []
  return raw.flatMap((x) => {
    const r = QueuedSet.safeParse(x)
    return r.success ? [r.data] : []
  })
}
export const savedLog = (date: string) => read<CheckInFields>(key('log', date))

/** After a successful POST /sessions: remember the check-in and drop only the sets it sent. */
export function markLogged(date: string, log: CheckInFields, sent: number) {
  write(key('log', date), log)
  write(key('sets', date), pendingSets(date).slice(sent))
}

/**
 * Add a finished set. If today's log already exists, post it straight away with the saved
 * check-in (server appends sets); otherwise queue it for the Log form. A day logged as skipped
 * queues too, so the user picks Done or Shorter. Returns where it went.
 */
export async function addSet(
  api: ApiClient,
  date: string,
  set: SetInput,
): Promise<'posted' | 'queued'> {
  const stored = savedLog(date)
  if (stored && stored.status !== 'skipped') {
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

/** A confirmed gym check-in today, so starting a workout doesn't read location again. */
export const checkedInToday = (date: string) => localStorage.getItem(key('checkin', date)) !== null
export const markCheckedIn = (date: string) => localStorage.setItem(key('checkin', date), '1')

/**
 * Wipe every ARC key on this device (used by "Delete all my data" and sign-out). In demo mode only
 * the demo's own keys go, never a real account's unsent sets.
 */
export function clearLocal() {
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith(prefix())) localStorage.removeItem(k)
  } catch {
    // Storage blocked: nothing stored.
  }
}
