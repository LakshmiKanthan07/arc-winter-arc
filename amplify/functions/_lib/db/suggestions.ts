// Suggestion repository (docs/data-model.md A12–A14).
import { GetCommand, PutCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import type { Suggestion } from '../../../../shared/types'
import { doc, strip, tableName } from './client'
import { keys, userPk } from './keys'

/** Use newDatedId(date) for suggestionId so the latest sorts last. */
export async function putSuggestion(s: Suggestion): Promise<void> {
  await doc.send(
    new PutCommand({
      TableName: tableName(),
      Item: { ...s, ...keys.suggestion(s.userId, s.suggestionId) },
    }),
  )
}

export async function getSuggestion(
  userId: string,
  suggestionId: string,
): Promise<Suggestion | undefined> {
  const out = await doc.send(
    new GetCommand({ TableName: tableName(), Key: keys.suggestion(userId, suggestionId) }),
  )
  return out.Item ? strip<Suggestion>(out.Item) : undefined
}

export async function getLatestSuggestion(userId: string): Promise<Suggestion | undefined> {
  const out = await doc.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: 'pk = :pk AND begins_with(sk, :p)',
      ExpressionAttributeValues: { ':pk': userPk(userId), ':p': 'SUGGESTION#' },
      ScanIndexForward: false,
      Limit: 1,
    }),
  )
  const item = out.Items?.[0]
  return item ? strip<Suggestion>(item) : undefined
}

export type RespondResult =
  | { status: 'ok'; suggestion: Suggestion }
  | { status: 'not_found' }
  | { status: 'already_answered' }

/** pending → accepted | rejected, once. The key scopes it to the caller, so another user's id is not_found. */
export async function respondToSuggestion(
  userId: string,
  suggestionId: string,
  response: 'accepted' | 'rejected',
): Promise<RespondResult> {
  try {
    const out = await doc.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: keys.suggestion(userId, suggestionId),
        UpdateExpression: 'SET #r = :r',
        ConditionExpression: 'attribute_exists(pk) AND #r = :pending',
        ExpressionAttributeNames: { '#r': 'response' },
        ExpressionAttributeValues: { ':r': response, ':pending': 'pending' },
        ReturnValues: 'ALL_NEW',
        ReturnValuesOnConditionCheckFailure: 'ALL_OLD',
      }),
    )
    return { status: 'ok', suggestion: strip<Suggestion>(out.Attributes ?? {}) }
  } catch (err) {
    const e = err as { name?: string; Item?: unknown }
    if (e?.name !== 'ConditionalCheckFailedException') throw err
    return e.Item ? { status: 'already_answered' } : { status: 'not_found' }
  }
}
