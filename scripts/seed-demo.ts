// Seeds SAMPLE data into YOUR dev sandbox table. Never run against production.
// Usage: ARC_TABLE=<sandbox table name> npx tsx scripts/seed-demo.ts --sandbox [YYYY-MM-DD]
import { pathToFileURL } from 'node:url'
import { batchWriteAll, tableName } from '../amplify/functions/_lib/db/client'
import { keys } from '../amplify/functions/_lib/db/keys'
import { buildDemoData, type DemoData } from './seed-demo-data'

export { buildDemoData } from './seed-demo-data'

/** DemoData → table items with storage keys (docs/data-model.md §2). Pure. */
export function toItems(d: DemoData): Record<string, unknown>[] {
  return [
    ...d.profiles.map((p) => ({ ...p, ...keys.profile(p.userId) })),
    ...d.goals.map((g) => ({ ...g, ...keys.goal(g.userId, g.effectiveFrom) })),
    ...d.sessions.map((s) => ({ ...s, ...keys.session(s.userId, s.date) })),
    ...d.checkIns.map((c) => ({ ...c, ...keys.checkIn(c.userId, c.localDate, c.timestamp) })),
    ...d.checkIns
      .filter((c) => c.confirmed)
      .map((c) => ({ ...keys.checkInDay(c.userId, c.localDate), checkInId: c.checkInId })),
    { ...d.group, ...keys.group(d.group.groupId) },
    { pk: keys.invite(d.group.inviteCode).pk, sk: 'INVITE', groupId: d.group.groupId },
    ...d.members.map((m) => ({ ...m, ...keys.member(m.groupId, m.userId) })),
  ]
}

async function main(): Promise<void> {
  if (!process.argv.includes('--sandbox')) {
    throw new Error('Refusing to seed without --sandbox (dev sandbox tables only).')
  }
  const today =
    process.argv.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? new Date().toISOString().slice(0, 10)
  const items = toItems(buildDemoData(today))
  await batchWriteAll(items.map((Item) => ({ PutRequest: { Item } })))
  console.log(`Seeded ${items.length} SAMPLE items into ${tableName()} (today=${today}).`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e)
    process.exit(1)
  })
}
