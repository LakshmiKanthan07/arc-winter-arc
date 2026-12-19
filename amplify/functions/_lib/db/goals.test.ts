import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Goal } from '../../../../shared/types'
import { deletePendingGoal, getPendingGoal, putPendingGoal } from './index'

const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'
beforeEach(() => ddb.reset())

const today = '2026-12-19' // Saturday
const goal: Goal = {
  userId: 'u1',
  effectiveFrom: '2026-12-21',
  weeklyGoal: 3,
  dailyGoal: 6,
  trainingDays: [1, 3, 5],
  plan: [
    { exercise: 'squat', sets: 3, reps: 12 },
    { exercise: 'pushup', sets: 3, reps: 10 },
  ],
}
const futureRange = {
  ':pk': 'USER#u1',
  ':lo': 'GOAL#2026-12-19~',
  ':hi': 'GOAL#~',
}

describe('pending goal', () => {
  it('the future range excludes today and earlier, includes tomorrow on', () => {
    const inRange = (sk: string) => sk >= futureRange[':lo'] && sk <= futureRange[':hi']
    expect(inRange('GOAL#2026-12-19')).toBe(false)
    expect(inRange('GOAL#2026-12-01')).toBe(false)
    expect(inRange('GOAL#2026-12-20')).toBe(true)
    expect(inRange('GOAL#2027-01-04')).toBe(true)
    expect(inRange('PROFILE')).toBe(false)
  })

  it('getPendingGoal queries only future goals, latest first, and strips keys', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ ...goal, pk: 'USER#u1', sk: 'GOAL#2026-12-21' }] })
    expect(await getPendingGoal('u1', today)).toEqual(goal)
    const input = ddb.commandCalls(QueryCommand)[0].args[0].input
    expect(input.ExpressionAttributeValues).toEqual(futureRange)
    expect(input).toMatchObject({ ScanIndexForward: false, Limit: 1 })
  })

  it('getPendingGoal returns undefined when nothing is pending', async () => {
    ddb.on(QueryCommand).resolves({ Items: [] })
    expect(await getPendingGoal('u1', today)).toBeUndefined()
  })

  it('putPendingGoal refuses a goal that is not future-dated (past goals stay append-only)', async () => {
    await expect(putPendingGoal({ ...goal, effectiveFrom: today }, today)).rejects.toThrow(
      'goal_not_pending',
    )
    expect(ddb.calls()).toHaveLength(0)
  })

  it('putPendingGoal puts (overwriting the same date) when no other goal is pending', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ pk: 'USER#u1', sk: 'GOAL#2026-12-21' }] })
    ddb.on(PutCommand).resolves({})
    await putPendingGoal(goal, today)
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeValues).toEqual(
      futureRange,
    )
    expect(ddb.commandCalls(PutCommand)[0].args[0].input.Item).toEqual({
      ...goal,
      pk: 'USER#u1',
      sk: 'GOAL#2026-12-21',
    })
    expect(ddb.commandCalls(TransactWriteCommand)).toHaveLength(0)
  })

  it('putPendingGoal replaces a pending goal on another date in one transaction', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ pk: 'USER#u1', sk: 'GOAL#2026-12-28' }] })
    ddb.on(TransactWriteCommand).resolves({})
    await putPendingGoal(goal, today)
    const items = ddb.commandCalls(TransactWriteCommand)[0].args[0].input.TransactItems!
    expect(items[0].Put?.Item).toMatchObject({ sk: 'GOAL#2026-12-21' })
    expect(items[1].Delete?.Key).toEqual({ pk: 'USER#u1', sk: 'GOAL#2026-12-28' })
  })

  it('deletePendingGoal deletes only future goals and reports whether any existed', async () => {
    ddb
      .on(QueryCommand)
      .resolvesOnce({ Items: [{ pk: 'USER#u1', sk: 'GOAL#2026-12-21' }] })
      .resolvesOnce({ Items: [] })
    ddb.on(BatchWriteCommand).resolves({})
    expect(await deletePendingGoal('u1', today)).toBe(true)
    expect(
      ddb.commandCalls(BatchWriteCommand)[0].args[0].input.RequestItems?.['ArcTable-test'],
    ).toEqual([{ DeleteRequest: { Key: { pk: 'USER#u1', sk: 'GOAL#2026-12-21' } } }])
    expect(await deletePendingGoal('u1', today)).toBe(false)
    expect(ddb.commandCalls(BatchWriteCommand)).toHaveLength(1)
  })
})
