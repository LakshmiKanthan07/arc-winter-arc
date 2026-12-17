// CheckIn repository (docs/data-model.md A7–A9). No raw coordinates are ever stored.
import { GetCommand, PutCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { CheckIn } from '../../../../shared/types'
import { doc, isTxConditionFailure, queryAll, strip, tableName } from './client'
import { keys, userPk } from './keys'

/**
 * Saves a check-in. A confirmed one also takes the per-day lock in the same transaction,
 * so there is at most one confirmed check-in per user per local day.
 * Returns 'already_checked_in_today' (and writes nothing) if that day is already taken.
 * Use newDatedId(localDate) for checkInId.
 */
export async function putCheckIn(c: CheckIn): Promise<'saved' | 'already_checked_in_today'> {
  const Item = { ...c, ...keys.checkIn(c.userId, c.checkInId) }
  if (!c.confirmed) {
    await doc.send(new PutCommand({ TableName: tableName(), Item }))
    return 'saved'
  }
  try {
    await doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: tableName(),
              Item: { ...keys.checkInDay(c.userId, c.localDate), checkInId: c.checkInId },
              ConditionExpression: 'attribute_not_exists(pk)',
            },
          },
          { Put: { TableName: tableName(), Item } },
        ],
      }),
    )
    return 'saved'
  } catch (err) {
    if (isTxConditionFailure(err, 0)) return 'already_checked_in_today'
    throw err
  }
}

export async function getCheckIn(userId: string, checkInId: string): Promise<CheckIn | undefined> {
  const out = await doc.send(
    new GetCommand({ TableName: tableName(), Key: keys.checkIn(userId, checkInId) }),
  )
  return out.Item ? strip<CheckIn>(out.Item) : undefined
}

/** Check-ins with from ≤ localDate ≤ to (inclusive), oldest first. */
export async function listCheckIns(
  userId: string,
  range: { from: string; to: string },
): Promise<CheckIn[]> {
  const items = await queryAll({
    KeyConditionExpression: 'pk = :pk AND sk BETWEEN :lo AND :hi',
    // '~' sorts after '_' and every id character, so `to` is inclusive.
    ExpressionAttributeValues: {
      ':pk': userPk(userId),
      ':lo': `CHECKIN#${range.from}`,
      ':hi': `CHECKIN#${range.to}~`,
    },
  })
  return items.map((i) => strip<CheckIn>(i))
}
