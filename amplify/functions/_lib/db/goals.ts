// Pending goal (spec §6.9, docs/data-model.md A33–A35): a plan edit starts next Monday.
// Only goals with effectiveFrom > today are pending; those may be replaced or cancelled.
// Goals that already started stay append-only (addGoal / getActiveGoal in index.ts).
import { PutCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { Goal } from '../../../../shared/types'
import { batchWriteAll, doc, queryAll, strip, tableName } from './client'
import { keys, userPk } from './keys'

// '~' sorts after every digit, so this range is "GOAL# dated after today".
const futureRange = (userId: string, today: string) => ({
  KeyConditionExpression: 'pk = :pk AND sk BETWEEN :lo AND :hi',
  ExpressionAttributeValues: { ':pk': userPk(userId), ':lo': `GOAL#${today}~`, ':hi': 'GOAL#~' },
})

const futureKeys = async (userId: string, today: string) =>
  (await queryAll({ ...futureRange(userId, today), ProjectionExpression: 'pk, sk' })).map((i) => ({
    pk: String(i.pk),
    sk: String(i.sk),
  }))

/** The goal waiting to start (latest effectiveFrom after `today`), if any. */
export async function getPendingGoal(userId: string, today: string): Promise<Goal | undefined> {
  const out = await doc.send(
    new QueryCommand({
      TableName: tableName(),
      ...futureRange(userId, today),
      ScanIndexForward: false,
      Limit: 1,
    }),
  )
  const item = out.Items?.[0]
  return item ? strip<Goal>(item) : undefined
}

/**
 * Save `goal` as the one pending goal, replacing any other future-dated goal in one transaction.
 * Throws `goal_not_pending` unless goal.effectiveFrom > today.
 */
export async function putPendingGoal(goal: Goal, today: string): Promise<void> {
  if (goal.effectiveFrom <= today) throw new Error('goal_not_pending')
  const own = keys.goal(goal.userId, goal.effectiveFrom)
  const others = (await futureKeys(goal.userId, today)).filter((k) => k.sk !== own.sk)
  const Item = { ...goal, ...own }
  if (others.length === 0) {
    await doc.send(new PutCommand({ TableName: tableName(), Item }))
    return
  }
  await doc.send(
    new TransactWriteCommand({
      TransactItems: [
        { Put: { TableName: tableName(), Item } },
        ...others.map((Key) => ({ Delete: { TableName: tableName(), Key } })),
      ],
    }),
  )
}

/** Delete every future-dated goal. Returns false when nothing was pending. */
export async function deletePendingGoal(userId: string, today: string): Promise<boolean> {
  const pending = await futureKeys(userId, today)
  await batchWriteAll(pending.map((Key) => ({ DeleteRequest: { Key } })))
  return pending.length > 0
}
