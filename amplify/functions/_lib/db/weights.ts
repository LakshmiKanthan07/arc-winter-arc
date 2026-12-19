// Weight log repository (spec §6.8, docs/data-model.md A30–A32). One item per local date.
import { DeleteCommand, PutCommand } from '@aws-sdk/lib-dynamodb'
import type { WeightEntry } from '../../../../shared/types'
import { doc, queryAll, strip, tableName } from './client'
import { keys, userPk } from './keys'

/** Same localDate overwrites the earlier entry. */
export async function putWeight(w: WeightEntry): Promise<void> {
  await doc.send(
    new PutCommand({
      TableName: tableName(),
      Item: { ...w, ...keys.weight(w.userId, w.localDate) },
    }),
  )
}

/** Oldest first, inclusive date range. */
export async function listWeights(
  userId: string,
  range: { from: string; to: string },
): Promise<WeightEntry[]> {
  const items = await queryAll({
    KeyConditionExpression: 'pk = :pk AND sk BETWEEN :lo AND :hi',
    ExpressionAttributeValues: {
      ':pk': userPk(userId),
      ':lo': `WEIGHT#${range.from}`,
      ':hi': `WEIGHT#${range.to}`,
    },
  })
  return items.map((i) => strip<WeightEntry>(i))
}

/** Returns false when there was no entry for that date. */
export async function deleteWeight(userId: string, localDate: string): Promise<boolean> {
  const out = await doc.send(
    new DeleteCommand({
      TableName: tableName(),
      Key: keys.weight(userId, localDate),
      ReturnValues: 'ALL_OLD',
    }),
  )
  return out.Attributes !== undefined
}
