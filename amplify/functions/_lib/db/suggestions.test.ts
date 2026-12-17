import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Suggestion } from '../../../../shared/types'
import { getLatestSuggestion, getSuggestion, putSuggestion, respondToSuggestion } from './index'

const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'
beforeEach(() => ddb.reset())

const s: Suggestion = {
  suggestionId: '2026-12-17_x',
  userId: 'u1',
  date: '2026-12-17',
  type: 'lower_target',
  riskLevel: 'high',
  reasons: ['3 planned sessions missed in a row'],
  response: 'pending',
}
const condFailed = (Item?: unknown) =>
  Object.assign(new Error('cond'), { name: 'ConditionalCheckFailedException', Item })

describe('suggestions', () => {
  it('put + get are keyed in the caller partition', async () => {
    ddb.on(PutCommand).resolves({})
    ddb.on(GetCommand).resolves({})
    await putSuggestion(s)
    expect(ddb.commandCalls(PutCommand)[0].args[0].input.Item).toMatchObject({
      pk: 'USER#u1',
      sk: 'SUGGESTION#2026-12-17_x',
    })
    expect(await getSuggestion('u1', s.suggestionId)).toBeUndefined()
  })

  it('latest = newest sk first, limit 1', async () => {
    ddb.on(QueryCommand).resolves({ Items: [{ pk: 'p', sk: 's', ...s }] })
    expect(await getLatestSuggestion('u1')).toEqual(s)
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input).toMatchObject({
      ScanIndexForward: false,
      Limit: 1,
    })
  })

  it('respond: pending → accepted returns the updated suggestion', async () => {
    ddb.on(UpdateCommand).resolves({ Attributes: { pk: 'p', sk: 's', ...s, response: 'accepted' } })
    const r = await respondToSuggestion('u1', s.suggestionId, 'accepted')
    expect(r).toEqual({ status: 'ok', suggestion: { ...s, response: 'accepted' } })
    const input = ddb.commandCalls(UpdateCommand)[0].args[0].input
    expect(input.ConditionExpression).toBe('attribute_exists(pk) AND #r = :pending')
    expect(input.Key).toEqual({ pk: 'USER#u1', sk: 'SUGGESTION#2026-12-17_x' })
  })

  it('respond twice → already_answered', async () => {
    ddb.on(UpdateCommand).rejects(condFailed({ response: { S: 'accepted' } }))
    expect(await respondToSuggestion('u1', s.suggestionId, 'rejected')).toEqual({
      status: 'already_answered',
    })
  })

  it("respond to a missing or someone else's id → not_found", async () => {
    ddb.on(UpdateCommand).rejects(condFailed())
    expect(await respondToSuggestion('u2', s.suggestionId, 'accepted')).toEqual({
      status: 'not_found',
    })
  })
})
