// Repositories for ARC (docs/data-model.md). Every function is keyed by userId from the token.
// Reads return `undefined` when an item is missing.
import { GetCommand, PutCommand, QueryCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb'
import type { Goal, Group, Profile, Session } from '../../../../shared/types'
import { batchWriteAll, doc, queryAll, strip, tableName } from './client'
import { keys, userPk } from './keys'

export { keys, newDatedId } from './keys'
export * from './checkins'
export * from './suggestions'

// ---------- Profile ----------

export async function getProfile(userId: string): Promise<Profile | undefined> {
  const out = await doc.send(new GetCommand({ TableName: tableName(), Key: keys.profile(userId) }))
  return out.Item ? strip<Profile>(out.Item) : undefined
}

/** Full replace. Handlers merge with getProfile() first to keep faceId/gym fields. */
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

/** Last write wins: replaces the whole session for that date, sets included. */
export async function putSession(session: Session): Promise<void> {
  await doc.send(
    new PutCommand({
      TableName: tableName(),
      Item: { ...session, ...keys.session(session.userId, session.date) },
    }),
  )
}

export async function getSession(userId: string, date: string): Promise<Session | undefined> {
  const out = await doc.send(
    new GetCommand({ TableName: tableName(), Key: keys.session(userId, date) }),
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

// ---------- Groups (membership removal; used by DELETE /groups/{id}/me and DELETE /me) ----------

/** Removes the member and decrements memberCount; deletes the group + invite when it becomes empty. */
export async function removeGroupMember(groupId: string, userId: string): Promise<void> {
  const member = keys.member(groupId, userId)
  await doc.send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Delete: {
            TableName: tableName(),
            Key: { pk: member.pk, sk: member.sk },
            ConditionExpression: 'attribute_exists(pk)',
          },
        },
        {
          Update: {
            TableName: tableName(),
            Key: keys.group(groupId),
            UpdateExpression: 'SET memberCount = memberCount - :one',
            ConditionExpression: 'memberCount > :zero',
            ExpressionAttributeValues: { ':one': 1, ':zero': 0 },
          },
        },
      ],
    }),
  )
  const out = await doc.send(new GetCommand({ TableName: tableName(), Key: keys.group(groupId) }))
  const group = out.Item as Group | undefined
  if (group && group.memberCount === 0) {
    await doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Delete: {
              TableName: tableName(),
              Key: keys.group(groupId),
              ConditionExpression: 'memberCount = :zero',
              ExpressionAttributeValues: { ':zero': 0 },
            },
          },
          { Delete: { TableName: tableName(), Key: keys.invite(group.inviteCode) } },
        ],
      }),
    )
  }
}

// ---------- DELETE /me ----------

/**
 * Deletes every item in the user's partition and every group membership.
 * The Rekognition face (DeleteFaces) is removed by the handler, not here.
 */
export async function deleteAllForUser(userId: string): Promise<void> {
  const memberships = await queryAll({
    IndexName: 'byUser',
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
