import {
  DeleteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import type { WeightEntry } from '../../../../shared/types'
import { deleteWeight, listWeights, putWeight } from './index'

const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'
beforeEach(() => ddb.reset())

const w: WeightEntry = {
  userId: 'u1',
  localDate: '2026-12-18',
  weightKg: 72.4,
  createdAt: '2026-12-18T07:00:00.000+05:30',
}

describe('weights repository', () => {
  it('putWeight is an unconditional put keyed by local date (same-day overwrite)', async () => {
    ddb.on(PutCommand).resolves({})
    await putWeight(w)
    const input = ddb.commandCalls(PutCommand)[0].args[0].input
    expect(input.Item).toEqual({ ...w, pk: 'USER#u1', sk: 'WEIGHT#2026-12-18' })
    expect(input.ConditionExpression).toBeUndefined()
  })

  it('listWeights queries the caller partition by date range and strips keys', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ ...w, pk: 'USER#u1', sk: 'WEIGHT#2026-12-18' }] })
    expect(await listWeights('u1', { from: '2026-11-01', to: '2026-12-19' })).toEqual([w])
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input
    expect(input.KeyConditionExpression).toBe('pk = :pk AND sk BETWEEN :lo AND :hi')
    expect(input.ExpressionAttributeValues).toEqual({
      ':pk': 'USER#u1',
      ':lo': 'WEIGHT#2026-11-01',
      ':hi': 'WEIGHT#2026-12-19',
    })
  })

  it('deleteWeight deletes in the caller partition and reports whether it existed', async () => {
    ddb
      .on(DeleteCommand)
      .resolvesOnce({ Attributes: { pk: 'USER#u1' } })
      .resolvesOnce({})
    expect(await deleteWeight('u1', '2026-12-18')).toBe(true)
    expect(await deleteWeight('u1', '2026-12-17')).toBe(false)
    expect(ddb.commandCalls(DeleteCommand)[0].args[0].input.Key).toEqual({
      pk: 'USER#u1',
      sk: 'WEIGHT#2026-12-18',
    })
  })
})
