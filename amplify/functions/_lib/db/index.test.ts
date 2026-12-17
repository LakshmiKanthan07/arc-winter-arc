import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Session } from '../../../../shared/types'
import {
  deleteAllForUser,
  getActiveGoal,
  getProfile,
  getSession,
  listSessions,
  putSession,
  removeGroupMember,
} from './index'

const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'

beforeEach(() => ddb.reset())

const session: Session = {
  sessionId: 's1',
  userId: 'u1',
  date: '2026-12-17',
  status: 'done',
  energy: 3,
  motivation: 3,
  sleep: 7,
  durationSec: 1200,
  method: 'manual',
  livenessPassed: false,
  sets: [],
}

describe('profile', () => {
  it('returns undefined when missing', async () => {
    ddb.on(GetCommand).resolves({})
    expect(await getProfile('u1')).toBeUndefined()
    expect(ddb.commandCalls(GetCommand)[0].args[0].input.Key).toEqual({
      pk: 'USER#u1',
      sk: 'PROFILE',
    })
  })

  it('strips storage keys', async () => {
    ddb.on(GetCommand).resolves({ Item: { pk: 'USER#u1', sk: 'PROFILE', userId: 'u1', name: 'A' } })
    expect(await getProfile('u1')).toEqual({ userId: 'u1', name: 'A' })
  })
})

describe('getActiveGoal', () => {
  it('queries latest effectiveFrom ≤ date, newest first, limit 1', async () => {
    ddb.on(QueryCommand).resolves({
      Items: [
        {
          pk: 'USER#u1',
          sk: 'GOAL#2026-12-10',
          userId: 'u1',
          effectiveFrom: '2026-12-10',
          weeklyGoal: 2,
        },
      ],
    })
    const goal = await getActiveGoal('u1', '2026-12-17')
    expect(goal).toMatchObject({ effectiveFrom: '2026-12-10', weeklyGoal: 2 })
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input
    expect(input).toMatchObject({
      KeyConditionExpression: 'pk = :pk AND sk BETWEEN :lo AND :hi',
      ExpressionAttributeValues: { ':pk': 'USER#u1', ':lo': 'GOAL#', ':hi': 'GOAL#2026-12-17' },
      ScanIndexForward: false,
      Limit: 1,
    })
  })

  it('returns undefined before the first goal', async () => {
    ddb.on(QueryCommand).resolves({ Items: [] })
    expect(await getActiveGoal('u1', '2020-01-01')).toBeUndefined()
  })
})

describe('sessions', () => {
  it('keys a session by user and date (one per day, last write wins)', async () => {
    ddb.on(PutCommand).resolves({})
    await putSession(session)
    const item = ddb.commandCalls(PutCommand)[0].args[0].input.Item
    expect(item).toMatchObject({ pk: 'USER#u1', sk: 'SESSION#2026-12-17', sessionId: 's1' })
    expect(ddb.commandCalls(PutCommand)[0].args[0].input.ConditionExpression).toBeUndefined()
  })

  it('getSession returns undefined when missing', async () => {
    ddb.on(GetCommand).resolves({})
    expect(await getSession('u1', '2026-12-17')).toBeUndefined()
  })

  it('listSessions follows pagination and uses an inclusive date range', async () => {
    ddb
      .on(QueryCommand)
      .resolvesOnce({
        Items: [{ pk: 'x', sk: 'y', date: '2026-12-01' }],
        LastEvaluatedKey: { pk: 'x', sk: 'y' },
      })
      .resolvesOnce({ Items: [{ pk: 'x', sk: 'z', date: '2026-12-02' }] })
    const out = await listSessions('u1', { from: '2026-12-01', to: '2026-12-14' })
    expect(out.map((s) => s.date)).toEqual(['2026-12-01', '2026-12-02'])
    const calls = ddb.commandCalls(QueryCommand)
    expect(calls).toHaveLength(2)
    expect(calls[0].args[0].input.ExpressionAttributeValues).toEqual({
      ':pk': 'USER#u1',
      ':lo': 'SESSION#2026-12-01',
      ':hi': 'SESSION#2026-12-14',
    })
    expect(calls[1].args[0].input.ExclusiveStartKey).toEqual({ pk: 'x', sk: 'y' })
  })
})

describe('removeGroupMember', () => {
  it('deletes the group and its invite when the last member leaves', async () => {
    ddb.on(TransactWriteCommand).resolves({})
    ddb.on(GetCommand).resolves({ Item: { groupId: 'g1', inviteCode: 'WNTR26', memberCount: 0 } })
    await removeGroupMember('g1', 'u1')
    const tx = ddb.commandCalls(TransactWriteCommand)
    expect(tx).toHaveLength(2)
    expect(tx[0].args[0].input.TransactItems?.[0].Delete?.Key).toEqual({
      pk: 'GROUP#g1',
      sk: 'MEMBER#u1',
    })
    expect(tx[1].args[0].input.TransactItems?.[1].Delete?.Key).toEqual({
      pk: 'INVITE#WNTR26',
      sk: 'INVITE',
    })
  })

  it('keeps the group while others remain', async () => {
    ddb.on(TransactWriteCommand).resolves({})
    ddb.on(GetCommand).resolves({ Item: { groupId: 'g1', inviteCode: 'WNTR26', memberCount: 3 } })
    await removeGroupMember('g1', 'u1')
    expect(ddb.commandCalls(TransactWriteCommand)).toHaveLength(1)
  })
})

describe('deleteAllForUser', () => {
  it('leaves every group and batch-deletes the whole user partition, retrying unprocessed items', async () => {
    const own = Array.from({ length: 30 }, (_, i) => ({ pk: 'USER#u1', sk: `SESSION#${i}` }))
    ddb
      .on(QueryCommand, { IndexName: 'byUser' })
      .resolves({ Items: [{ groupId: 'g1' }, { groupId: 'g2' }] })
      .on(QueryCommand, { KeyConditionExpression: 'pk = :pk' })
      .resolves({ Items: own })
    ddb.on(TransactWriteCommand).resolves({})
    ddb.on(GetCommand).resolves({ Item: { memberCount: 2, inviteCode: 'WNTR26' } })
    const unprocessed = { DeleteRequest: { Key: own[0] } }
    ddb
      .on(BatchWriteCommand)
      .resolvesOnce({ UnprocessedItems: { 'ArcTable-test': [unprocessed] } })
      .resolves({})

    await deleteAllForUser('u1')

    const leaves = ddb
      .commandCalls(TransactWriteCommand)
      .map((c) => c.args[0].input.TransactItems?.[0].Delete?.Key)
    expect(leaves).toEqual([
      { pk: 'GROUP#g1', sk: 'MEMBER#u1' },
      { pk: 'GROUP#g2', sk: 'MEMBER#u1' },
    ])
    const batches = ddb
      .commandCalls(BatchWriteCommand)
      .map((c) => c.args[0].input.RequestItems?.['ArcTable-test'])
    expect(batches.map((b) => b?.length)).toEqual([25, 1, 5])
    const deleted = batches.flat().map((r) => r?.DeleteRequest?.Key?.pk)
    expect(new Set(deleted)).toEqual(new Set(['USER#u1']))
  })
})
