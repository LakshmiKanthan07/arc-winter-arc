import type { BadgeId, SeasonRecap } from '../../shared/rules/recap'
import { shortDate } from './progress'

export const BADGE_TEXT: Record<BadgeId, { name: string; how: string }> = {
  first_session: { name: 'First session', how: 'Log your first workout.' },
  first_verified_set: {
    name: 'Verified set',
    how: 'Save a set counted by the camera, with only you in view.',
  },
  first_cold_checkin: { name: 'Cold start', how: 'Check in at the gym when it feels below 10 °C.' },
  four_week_streak: {
    name: 'Four-week streak',
    how: 'Four full weeks in a row with every planned day done.',
  },
  comeback: { name: 'Comeback', how: 'Train on a planned day right after missing one.' },
}

const EXERCISE: Record<string, string> = { squat: 'squats', pushup: 'push-ups', curl: 'curls' }
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Season totals as label/value rows, shared by the screen and the share card. */
export function recapRows(r: SeasonRecap): [string, string][] {
  return [
    ['Time trained', plural(r.minutes, 'minute')],
    [
      'Planned days done',
      r.consistencyPct === null
        ? 'None finished yet'
        : `${r.completedPlannedDays} of ${r.plannedDays} (${r.consistencyPct}%)`,
    ],
    ['Best streak', plural(r.bestStreak, 'day')],
    ['Current streak', plural(r.currentStreak, 'day')],
    ['Reps', String(r.reps)],
    ['Verified sets', String(r.verifiedSets)],
    ['Best set', r.bestSet ? `${r.bestSet.reps} ${EXERCISE[r.bestSet.exercise]}` : 'None yet'],
    ['Gym check-ins', String(r.checkIns)],
    ['Determination points', String(r.determinationPoints)],
    [
      'Coldest check-in',
      r.coldestCheckIn
        ? `${r.coldestCheckIn.feelsLikeC} °C on ${shortDate(r.coldestCheckIn.date)}`
        : 'None yet',
    ],
  ]
}

/** The words on the share card: only fields from GET /recap, which has nothing private. */
export function shareText(r: SeasonRecap): string {
  const badges = r.badges.filter((b) => b.earnedOn).map((b) => BADGE_TEXT[b.id].name)
  return [
    `My Winter Arc so far: ${plural(r.sessions, 'session')} since ${shortDate(r.seasonStart)}.`,
    ...recapRows(r)
      .filter(([, v]) => !/^None/.test(v))
      .map(([k, v]) => `${k}: ${v}`),
    badges.length ? `Badges: ${badges.join(', ')}` : '',
    'ARC: Don’t just start your Winter Arc. Finish it.',
  ]
    .filter(Boolean)
    .join('\n')
}
