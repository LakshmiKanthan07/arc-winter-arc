// Route group: /groups*. Spec §6.7. Group data is read only after a membership check, and a
// leaderboard row carries only displayName, streak, consistencyPct and determinationScore.
import { randomInt, randomUUID } from 'node:crypto'
import { z } from 'zod'
import {
  GroupCreateInput,
  GroupJoinInput,
  INVITE_CODE_ALPHABET,
  InviteCode,
  type Group,
  type LeaderboardEntry,
} from '../../../shared/types'
import { HttpError, json, noContent, notFound, parseBody, router, validate } from '../_lib/http'
import type { GroupRepo } from '../_lib/repos'
import { loadSummary } from '../_lib/summary'

const JoinBody = GroupJoinInput.extend({
  inviteCode: z
    .string()
    .transform((c) => c.trim().toUpperCase())
    .pipe(InviteCode),
})
const Metric = z.enum(['streak', 'consistency', 'determination'])
const LeaderboardQuery = z.strictObject({ metric: Metric.default('streak') })

const groupView = (g: Group) => ({
  groupId: g.groupId,
  name: g.name,
  inviteCode: g.inviteCode,
  memberCount: g.memberCount,
})

export const newInviteCode = () =>
  Array.from(
    { length: 6 },
    () => INVITE_CODE_ALPHABET[randomInt(INVITE_CODE_ALPHABET.length)],
  ).join('')

const METRIC_KEY = {
  streak: 'streak',
  consistency: 'consistencyPct',
  determination: 'determinationScore',
} as const

type MemberNumbers = Omit<LeaderboardEntry, 'displayName'>

/** Warm-Lambda cache of other members' numbers: a busy group costs ~4 queries per member once a minute, not per view. */
export const STATS_TTL_MS = 60_000

export const makeGroupsHandler = (repo: GroupRepo, now: () => Date = () => new Date()) => {
  // shortcut: per-container cache; upgrade to stats stored on MEMBER# items when data-dynamo adds updateMemberStats.
  const cache = new Map<string, { at: number; numbers: MemberNumbers }>()

  const numbersFor = async (memberId: string, at: Date, fresh: boolean): Promise<MemberNumbers> => {
    const hit = cache.get(memberId)
    if (!fresh && hit && at.getTime() - hit.at < STATS_TTL_MS) return hit.numbers
    const profile = await repo.getProfile(memberId)
    const s = profile ? await loadSummary(repo, profile, at) : undefined
    const numbers = {
      streak: s?.streak ?? 0,
      consistencyPct: s?.consistencyPct ?? 0,
      // Only check-ins with a face-verified set that day count here.
      determinationScore: s?.determination.weekVerifiedPoints ?? 0,
    }
    cache.set(memberId, { at: at.getTime(), numbers })
    return numbers
  }

  return router({
    'POST /groups': async ({ userId, event }) => {
      const input = parseBody(event, GroupCreateInput)
      const at = now().toISOString()
      for (let attempt = 0; attempt < 5; attempt++) {
        const group: Group = {
          groupId: randomUUID(),
          name: input.name,
          inviteCode: newInviteCode(),
          ownerId: userId,
          createdAt: at,
          memberCount: 1,
        }
        const member = {
          groupId: group.groupId,
          userId,
          displayName: input.displayName,
          joinedAt: at,
        }
        if (await repo.createGroup(group, member)) return json(201, { group: groupView(group) })
      }
      throw new Error('invite_code_exhausted')
    },

    'GET /groups': async ({ userId }) => {
      const mine = await repo.listMyGroups(userId)
      return json(200, {
        groups: mine
          .filter((x) => x.member.userId === userId)
          .map((x) => ({ ...groupView(x.group), myDisplayName: x.member.displayName })),
      })
    },

    'POST /groups/join': async ({ userId, event }) => {
      const input = parseBody(event, JoinBody)
      const groupId = await repo.getGroupIdByInvite(input.inviteCode)
      if (!groupId) throw notFound()
      const result = await repo.joinGroup({
        groupId,
        userId,
        displayName: input.displayName,
        joinedAt: now().toISOString(),
      })
      if (result === 'full')
        throw new HttpError(409, 'group_full', 'This group already has 20 members')
      const group = await repo.getGroup(groupId)
      if (!group) throw notFound()
      return json(200, { group: groupView(group) })
    },

    'GET /groups/{id}/leaderboard': async ({ userId, event }) => {
      const { metric } = validate(LeaderboardQuery, event.queryStringParameters ?? {})
      const groupId = event.pathParameters?.id
      // Not a member (or no such group) → 404 either way: never reveal that a group exists.
      if (!groupId || !(await repo.getMember(groupId, userId))) throw notFound()
      const [group, members] = await Promise.all([
        repo.getGroup(groupId),
        repo.listMembers(groupId),
      ])
      if (!group) throw notFound()

      const at = now()
      const rows = await Promise.all(
        members.map(async (m) => {
          const isMe = m.userId === userId
          // The caller always sees their own latest numbers.
          const entry: LeaderboardEntry = {
            displayName: m.displayName,
            ...(await numbersFor(m.userId, at, isMe)),
          }
          return { entry, isMe }
        }),
      )
      const key = METRIC_KEY[metric]
      rows.sort(
        (a, b) =>
          b.entry[key] - a.entry[key] || a.entry.displayName.localeCompare(b.entry.displayName),
      )
      return json(200, {
        group: { groupId: group.groupId, name: group.name, memberCount: group.memberCount },
        metric,
        entries: rows.map((r, i) => ({ rank: i + 1, ...r.entry, isMe: r.isMe })),
      })
    },

    'DELETE /groups/{id}/me': async ({ userId, event }) => {
      const groupId = event.pathParameters?.id
      if (!groupId || !(await repo.removeGroupMember(groupId, userId))) throw notFound()
      return noContent()
    },
  })
}
