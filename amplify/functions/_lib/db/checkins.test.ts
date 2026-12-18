import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import type { CheckIn } from '../../../../shared/types'
import { getCheckIn, listCheckIns, newDatedId, putCheckIn } from './index'

const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'
beforeEach(() => ddb.reset())

const base: CheckIn = {
  checkInId: '2026-12-17_abc',
  userId: 'u1',
  timestamp: '2026-12-17T07:30:00.000+05:30',
  localDate: '2026-12-17',
  distanceM: 40,
  accuracyM: 20,
  confirmed: true,
  points: 30,
}

const txCancelled = (codes: string[]) =>
  Object.assign(new Error('cancelled'), {
    name: 'TransactionCanceledException',
    CancellationReasons: codes.map((Code) => ({ Code })),
  })

describe('putCheckIn', () => {
  it('confirmed: writes the day lock and the check-in atomically', async () => {
    ddb.on(TransactWriteCommand).resolves({})
    expect(await putCheckIn(base)).toBe('saved')
    const items = ddb.commandCalls(TransactWriteCommand)[0].args[0].input.TransactItems ?? []
    expect(items[0].Put).toMatchObject({
      Item: { pk: 'USER#u1', sk: 'CHECKIN_DAY#2026-12-17', checkInId: '2026-12-17_abc' },
      ConditionExpression: 'attribute_not_exists(pk)',
    })
    expect(items[1].Put?.Item).toMatchObject({ pk: 'USER#u1', sk: 'CHECKIN#2026-12-17_abc' })
    expect(items[1].Put?.Item).not.toHaveProperty('lat')
  })

  it('second confirmed check-in the same day is refused', async () => {
    ddb.on(TransactWriteCommand).rejects(txCancelled(['ConditionalCheckFailed', 'None']))
    expect(await putCheckIn(base)).toBe('already_checked_in_today')
  })

  it('other transaction errors propagate', async () => {
    ddb.on(TransactWriteCommand).rejects(new Error('boom'))
    await expect(putCheckIn(base)).rejects.toThrow('boom')
  })

  it('not confirmed: plain put, no day lock', async () => {
    ddb.on(PutCommand).resolves({})
    const r = await putCheckIn({
      ...base,
      confirmed: false,
      points: 0,
      notConfirmedReason: 'outside_radius',
    })
    expect(r).toBe('saved')
    expect(ddb.commandCalls(TransactWriteCommand)).toHaveLength(0)
  })
})

describe('reads', () => {
  it('getCheckIn is a GetItem in the caller partition; undefined when missing', async () => {
    ddb.on(GetCommand).resolves({})
    expect(await getCheckIn('u1', '2026-12-17_abc')).toBeUndefined()
    expect(ddb.commandCalls(GetCommand)[0].args[0].input.Key).toEqual({
      pk: 'USER#u1',
      sk: 'CHECKIN#2026-12-17_abc',
    })
  })

  it('listCheckIns range includes the whole last day', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ pk: 'USER#u1', sk: 'CHECKIN#x', checkInId: 'x' }] })
    expect(await listCheckIns('u1', { from: '2026-12-14', to: '2026-12-20' })).toEqual([
      { checkInId: 'x' },
    ])
    const v = ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeValues ?? {}
    expect(v[':lo']).toBe('CHECKIN#2026-12-14')
    expect(v[':hi']).toBe('CHECKIN#2026-12-20~')
    expect(`CHECKIN#${newDatedId('2026-12-20')}` < v[':hi']).toBe(true)
    expect(`CHECKIN#${newDatedId('2026-12-21')}` > v[':hi']).toBe(true)
  })
})
