// Seeds SAMPLE data into YOUR dev sandbox table. Never run against production.
// Usage: ARC_TABLE=<sandbox table name> npx tsx scripts/seed-demo.ts --sandbox [--user <cognito-sub>] [--reset] [YYYY-MM-DD]
//   --user: put the demo user's records under that id (whoever signs in to the sandbox) and make
//   them a member of the sample group. Default: sample-user-arjun. Friends stay sample users.
//   Idempotent: every item has a fixed key, so a re-run overwrites instead of duplicating.
//   --reset: first deletes everything in the sample users' and sample group's partitions
//   (rehearsal sessions, check-ins, suggestions, face checks, anyone who joined the sample group).
//   With --user that includes ALL of that user's records: only use a dedicated demo account.
import { pathToFileURL } from 'node:url'
import { batchWriteAll, queryAll, tableName } from '../amplify/functions/_lib/db/client'
import { groupPk, keys, userPk } from '../amplify/functions/_lib/db/keys'
import { localDate } from '../shared/rules/dates'
import { DEMO_TIMEZONE, buildDemoData, type DemoData } from '../shared/demo-data'

export { buildDemoData } from '../shared/demo-data'

/** DemoData → table items with storage keys (docs/data-model.md §2). Pure. */
export function toItems(d: DemoData): Record<string, unknown>[] {
  return [
    ...d.profiles.map((p) => ({ ...p, ...keys.profile(p.userId) })),
    ...d.goals.map((g) => ({ ...g, ...keys.goal(g.userId, g.effectiveFrom) })),
    ...d.sessions.map((s) => ({ ...s, ...keys.session(s.userId, s.date) })),
    ...d.checkIns.map((c) => ({ ...c, ...keys.checkIn(c.userId, c.checkInId) })),
    ...d.checkIns
      .filter((c) => c.confirmed)
      .map((c) => ({ ...keys.checkInDay(c.userId, c.localDate), checkInId: c.checkInId })),
    { ...d.group, ...keys.group(d.group.groupId) },
    { pk: keys.invite(d.group.inviteCode).pk, sk: 'INVITE', groupId: d.group.groupId },
    ...d.members.map((m) => ({ ...m, ...keys.member(m.groupId, m.userId) })),
    ...d.weights.map((w) => ({ ...w, ...keys.weight(w.userId, w.localDate) })),
  ]
}

/** Keys of every item in the sample partitions. Only fixed sample ids: never a prefix scan. */
async function sampleKeys(d: DemoData): Promise<{ pk: string; sk: string }[]> {
  const pks = [...d.profiles.map((p) => userPk(p.userId)), groupPk(d.group.groupId)]
  const found = await Promise.all(
    pks.map((pk) =>
      queryAll({
        KeyConditionExpression: 'pk = :pk',
        ExpressionAttributeValues: { ':pk': pk },
        ProjectionExpression: 'pk, sk',
      }),
    ),
  )
  return [
    ...found.flat().map((i) => ({ pk: String(i.pk), sk: String(i.sk) })),
    { pk: keys.invite(d.group.inviteCode).pk, sk: 'INVITE' },
  ]
}

export async function seed(opts: {
  today: string
  reset?: boolean
  userId?: string
}): Promise<number> {
  const d = buildDemoData(opts.today, opts.userId)
  if (opts.reset) {
    const del = await sampleKeys(d)
    await batchWriteAll(del.map((Key) => ({ DeleteRequest: { Key } })))
  }
  const items = toItems(d)
  await batchWriteAll(items.map((Item) => ({ PutRequest: { Item } })))
  return items.length
}

async function main(): Promise<void> {
  const args = process.argv.slice(2)
  if (!args.includes('--sandbox')) {
    throw new Error('Refusing to seed without --sandbox (dev sandbox tables only).')
  }
  const today = args.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? localDate(DEMO_TIMEZONE)
  const reset = args.includes('--reset')
  const userIdx = args.indexOf('--user')
  const userId = userIdx >= 0 ? args[userIdx + 1] : undefined
  if (userIdx >= 0 && !/^[\w-]{1,128}$/.test(userId ?? '')) {
    throw new Error('--user needs a Cognito sub (letters, digits, - and _ only).')
  }
  const n = await seed({ today, reset, ...(userId && { userId }) })
  console.log(
    `Seeded ${n} SAMPLE items into ${tableName()} (today=${today}${userId ? `, user=${userId}` : ''}${reset ? ', reset' : ''}).`,
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
