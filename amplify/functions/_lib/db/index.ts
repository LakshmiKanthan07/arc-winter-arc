// Repositories for ARC (docs/data-model.md). Every function is keyed by userId from the token.
// Reads return `undefined` when an item is missing.
import { GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import type { Goal, Profile, Session } from '../../../../shared/types'
import { batchWriteAll, doc, queryAll, strip, tableName } from './client'
import { removeGroupMember } from './groups'
import { ARC_GSI_BY_USER, keys, userPk } from './keys'

export { keys, newDatedId } from './keys'
export * from './checkins'
export * from './suggestions'
export * from './groups'
export * from './weights'
export * from './goals'

// ---------- Profile ----------

export async function getProfile(userId: string): Promise<Profile | undefined> {
  const out = await doc.send(new GetCommand({ TableName: tableName(), Key: keys.profile(userId) }))
  if (!out.Item) return undefined
  // Face fields from before v2.0: never leave the repository, and the next profile write drops them.
  const { faceId: _id, faceConsent: _consent, ...item } = out.Item
  return strip<Profile>(item)
}

/** Full replace. Handlers merge with getProfile() first to keep the gym fields. */
export async function putProfile(profile: Profile): Promise<void> {
  await doc.send(
    new PutCommand({
      TableName: tableName(),
      Item: { ...profile, ...keys.profile(profile.userId) },
    }),
  )
}

// ---------- Goal (append-only, effective-dated) ----------

/** Same (userId, effectiveFrom) overwrites that day's entry; handlers only write effectiveFrom = today. */
export async function addGoal(goal: Goal): Promise<void> {
  await doc.send(
    new PutCommand({
      TableName: tableName(),
      Item: { ...goal, ...keys.goal(goal.userId, goal.effectiveFrom) },
    }),
  )
}

/** Goal active on `date`: latest effectiveFrom ≤ date. */
export async function getActiveGoal(userId: string, date: string): Promise<Goal | undefined> {
  const out = await doc.send(
    new QueryCommand({
      TableName: tableName(),
      KeyConditionExpression: 'pk = :pk AND sk BETWEEN :lo AND :hi',
      ExpressionAttributeValues: { ':pk': userPk(userId), ':lo': 'GOAL#', ':hi': `GOAL#${date}` },
      ScanIndexForward: false,
      Limit: 1,
    }),
  )
  const item = out.Items?.[0]
  return item ? strip<Goal>(item) : undefined
}

/** All goals, oldest first. */
export async function listGoals(userId: string): Promise<Goal[]> {
  const items = await queryAll({
    KeyConditionExpression: 'pk = :pk AND begins_with(sk, :p)',
    ExpressionAttributeValues: { ':pk': userPk(userId), ':p': 'GOAL#' },
  })
  return items.map((i) => strip<Goal>(i))
}

// ---------- Session (+ embedded sets), one per user per date ----------

/** The stored session changed since it was read: read it again and retry. */
export class SessionConflictError extends Error {
  override name = 'SessionConflictError'
}

/**
 * Replaces the whole session for that date, sets included, only if it is still as the caller read it:
 * absent without `previous`, else with as many sets (sets are only ever appended).
 */
export async function putSession(session: Session, previous?: Session): Promise<void> {
  try {
    await doc.send(
      new PutCommand({
        TableName: tableName(),
        Item: { ...session, ...keys.session(session.userId, session.date) },
        ...(previous
          ? {
              ConditionExpression: 'size(#sets) = :count',
              ExpressionAttributeNames: { '#sets': 'sets' },
              ExpressionAttributeValues: { ':count': previous.sets.length },
            }
          : { ConditionExpression: 'attribute_not_exists(pk)' }),
      }),
    )
  } catch (err) {
    if ((err as { name?: string })?.name !== 'ConditionalCheckFailedException') throw err
    throw new SessionConflictError()
  }
}

export async function getSession(userId: string, date: string): Promise<Session | undefined> {
  const out = await doc.send(
    // Consistent: after a SessionConflictError the caller re-reads at once and must see the winner.
    new GetCommand({
      TableName: tableName(),
      Key: keys.session(userId, date),
      ConsistentRead: true,
    }),
  )
  return out.Item ? strip<Session>(out.Item) : undefined
}

/** Sessions with from ≤ date ≤ to (inclusive), oldest first. */
export async function listSessions(
  userId: string,
  range: { from: string; to: string },
): Promise<Session[]> {
  const items = await queryAll({
    KeyConditionExpression: 'pk = :pk AND sk BETWEEN :lo AND :hi',
    ExpressionAttributeValues: {
      ':pk': userPk(userId),
      ':lo': `SESSION#${range.from}`,
      ':hi': `SESSION#${range.to}`,
    },
  })
  return items.map((i) => strip<Session>(i))
}

// ---------- DELETE /me ----------

/** Deletes every item in the user's partition (old FACECHECK# items too) and every group membership. */
export async function deleteAllForUser(userId: string): Promise<void> {
  const memberships = await queryAll({
    IndexName: ARC_GSI_BY_USER,
    KeyConditionExpression: 'gsi1pk = :pk',
    ExpressionAttributeValues: { ':pk': userPk(userId) },
  })
  for (const m of memberships) {
    await removeGroupMember(String(m.groupId), userId)
  }

  const own = await queryAll({
    KeyConditionExpression: 'pk = :pk',
    ExpressionAttributeValues: { ':pk': userPk(userId) },
    ProjectionExpression: 'pk, sk',
  })
  await batchWriteAll(own.map((k) => ({ DeleteRequest: { Key: { pk: k.pk, sk: k.sk } } })))
}
