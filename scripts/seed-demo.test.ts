import { BatchWriteCommand, DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { buildDemoData } from '../shared/demo-data'
import { seed, toItems } from './seed-demo'

const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'
beforeEach(() => {
  ddb.reset()
  ddb.on(BatchWriteCommand).resolves({})
})

const today = '2026-12-17'
type Req = {
  PutRequest?: { Item: Record<string, unknown> }
  DeleteRequest?: { Key: Record<string, unknown> }
}
const requests = () =>
  ddb
    .commandCalls(BatchWriteCommand)
    .flatMap((c) => Object.values(c.args[0].input.RequestItems ?? {}).flat() as Req[])

describe('toItems', () => {
  it('keys every record uniquely', () => {
    const items = toItems(buildDemoData(today))
    expect(items.every((i) => typeof i.pk === 'string' && typeof i.sk === 'string')).toBe(true)
    expect(new Set(items.map((i) => `${i.pk}|${i.sk}`)).size).toBe(items.length)
  })
})

describe('seed', () => {
  it('is idempotent: a re-run writes the same keyed items and deletes nothing', async () => {
    await seed({ today })
    const first = requests()
    ddb.resetHistory()
    await seed({ today })
    expect(requests()).toEqual(first)
    expect(first.every((r) => r.PutRequest)).toBe(true)
    expect(ddb.commandCalls(QueryCommand)).toHaveLength(0)
  })

  it('--reset deletes only the sample partitions, then seeds', async () => {
    ddb
      .on(QueryCommand)
      .callsFake((input: { ExpressionAttributeValues: Record<string, string> }) => ({
        Items: [{ pk: input.ExpressionAttributeValues[':pk'], sk: 'SESSION#2026-12-01' }],
      }))
    const n = await seed({ today, reset: true })
    const queried = ddb
      .commandCalls(QueryCommand)
      .map((c) => c.args[0].input.ExpressionAttributeValues?.[':pk'])
    expect(queried.sort()).toEqual([
      'GROUP#sample-group-winter',
      'USER#sample-friend-1',
      'USER#sample-friend-2',
      'USER#sample-friend-3',
      'USER#sample-user-arjun',
    ])
    const reqs = requests()
    const deletes = reqs.filter((r) => r.DeleteRequest).map((r) => r.DeleteRequest!.Key)
    expect(deletes).toHaveLength(6)
    expect(deletes).toContainEqual({ pk: 'INVITE#WNTR26', sk: 'INVITE' })
    expect(
      deletes.every((k) => /^(USER#sample-|GROUP#sample-|INVITE#WNTR26)/.test(String(k.pk))),
    ).toBe(true)
    // Deletes happen before puts.
    const firstPut = reqs.findIndex((r) => r.PutRequest)
    expect(reqs.slice(firstPut).every((r) => r.PutRequest)).toBe(true)
    expect(reqs.length - firstPut).toBe(n)
  })
  it('--user puts the demo user under the given id and in the sample group', async () => {
    const sub = '1a2b3c4d-0000-4000-8000-123456789abc'
    await seed({ today, userId: sub })
    const pks = requests().map((r) => String(r.PutRequest!.Item.pk))
    expect(pks).not.toContain('USER#sample-user-arjun')
    expect(pks).toContain(`USER#${sub}`)
    const items = requests().map((r) => r.PutRequest!.Item)
    expect(items).toContainEqual(
      expect.objectContaining({
        pk: 'GROUP#sample-group-winter',
        sk: `MEMBER#${sub}`,
        gsi1pk: `USER#${sub}`,
      }),
    )
    expect(items).toContainEqual(
      expect.objectContaining({ pk: `USER#${sub}`, sk: 'PROFILE', name: 'Sample: Arjun' }),
    )
    expect(items.filter((i) => String(i.sk).startsWith('MEMBER#sample-friend-'))).toHaveLength(3)
  })
})
