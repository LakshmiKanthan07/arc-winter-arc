// Group + GroupMember repository (docs/data-model.md A17–A24).
// Callers must check membership (getMember) before returning any group data.
import { GetCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb'
import {
  MAX_GROUP_MEMBERS,
  type Group,
  type GroupMember,
  type MemberStats,
} from '../../../../shared/types'
import { doc, isTxConditionFailure, queryAll, strip, tableName } from './client'
import { ARC_GSI_BY_USER, groupPk, keys, userPk } from './keys'

/** Creates the group, its invite code and the owner's membership atomically. false = invite code taken (retry with a new code). */
export async function createGroup(group: Group, owner: GroupMember): Promise<boolean> {
  try {
    await doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: tableName(),
              Item: { ...keys.invite(group.inviteCode), groupId: group.groupId },
              ConditionExpression: 'attribute_not_exists(pk)',
            },
          },
          {
            Put: {
              TableName: tableName(),
              Item: { ...group, memberCount: 1, ...keys.group(group.groupId) },
              ConditionExpression: 'attribute_not_exists(pk)',
            },
          },
          {
            Put: {
              TableName: tableName(),
              Item: {
                ...owner,
                groupId: group.groupId,
                ...keys.member(group.groupId, owner.userId),
              },
            },
          },
        ],
      }),
    )
    return true
  } catch (err) {
    if (isTxConditionFailure(err, 0)) return false
    throw err
  }
}

export async function getGroupIdByInvite(code: string): Promise<string | undefined> {
  const out = await doc.send(new GetCommand({ TableName: tableName(), Key: keys.invite(code) }))
  return out.Item ? String(out.Item.groupId) : undefined
}

export async function getGroup(groupId: string): Promise<Group | undefined> {
  const out = await doc.send(new GetCommand({ TableName: tableName(), Key: keys.group(groupId) }))
  return out.Item ? strip<Group>(out.Item) : undefined
}

export async function getMember(groupId: string, userId: string): Promise<GroupMember | undefined> {
  const { pk, sk } = keys.member(groupId, userId)
  const out = await doc.send(new GetCommand({ TableName: tableName(), Key: { pk, sk } }))
  return out.Item ? strip<GroupMember>(out.Item) : undefined
}

export async function listMembers(groupId: string): Promise<GroupMember[]> {
  const items = await queryAll({
    KeyConditionExpression: 'pk = :pk AND begins_with(sk, :p)',
    ExpressionAttributeValues: { ':pk': groupPk(groupId), ':p': 'MEMBER#' },
  })
  return items.map((i) => strip<GroupMember>(i))
}

/**
 * Joins with the 20-member cap enforced atomically. An existing member gets their displayName updated.
 * Throws if the group does not exist (resolve it with getGroupIdByInvite first).
 */
export async function joinGroup(
  member: GroupMember,
): Promise<'joined' | 'already_member' | 'full'> {
  const { groupId, userId } = member
  try {
    await doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: tableName(),
              Key: keys.group(groupId),
              UpdateExpression: 'SET memberCount = memberCount + :one',
              ConditionExpression: 'attribute_exists(pk) AND memberCount < :max',
              ExpressionAttributeValues: { ':one': 1, ':max': MAX_GROUP_MEMBERS },
            },
          },
          {
            Put: {
              TableName: tableName(),
              Item: { ...member, ...keys.member(groupId, userId) },
              ConditionExpression: 'attribute_not_exists(pk)',
            },
          },
        ],
      }),
    )
    return 'joined'
  } catch (err) {
    if (isTxConditionFailure(err, 1)) {
      const { pk, sk } = keys.member(groupId, userId)
      await doc.send(
        new UpdateCommand({
          TableName: tableName(),
          Key: { pk, sk },
          UpdateExpression: 'SET displayName = :d',
          ExpressionAttributeValues: { ':d': member.displayName },
        }),
      )
      return 'already_member'
    }
    if (isTxConditionFailure(err, 0)) {
      if (await getGroup(groupId)) return 'full'
      throw new Error('group_not_found')
    }
    throw err
  }
}

/** The caller's groups with their own membership (A24). */
export async function listMyGroups(
  userId: string,
): Promise<{ group: Group; member: GroupMember }[]> {
  const items = await queryAll({
    IndexName: ARC_GSI_BY_USER,
    KeyConditionExpression: 'gsi1pk = :pk',
    ExpressionAttributeValues: { ':pk': userPk(userId) },
  })
  const rows = await Promise.all(
    items.map(async (i) => {
      const member = strip<GroupMember>(i)
      const group = await getGroup(member.groupId)
      return group ? { group, member } : undefined
    }),
  )
  return rows.filter((r) => r !== undefined)
}

/**
 * Removes the member and decrements memberCount; the last member out also deletes the group and invite.
 * Returns false (and changes nothing) if the user is not a member.
 */
export async function removeGroupMember(groupId: string, userId: string): Promise<boolean> {
  const { pk, sk } = keys.member(groupId, userId)
  try {
    await doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Delete: {
              TableName: tableName(),
              Key: { pk, sk },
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
  } catch (err) {
    if (isTxConditionFailure(err, 0)) return false
    throw err
  }
  const group = await getGroup(groupId)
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
  return true
}

/**
 * Caches the user's leaderboard numbers on every MEMBER# item they have (no-op with no groups).
 * A membership removed meanwhile is skipped, never recreated.
 */
export async function updateMemberStats(userId: string, stats: MemberStats): Promise<void> {
  const memberships = await queryAll({
    IndexName: ARC_GSI_BY_USER,
    KeyConditionExpression: 'gsi1pk = :pk',
    ExpressionAttributeValues: { ':pk': userPk(userId) },
    ProjectionExpression: 'pk, sk',
  })
  await Promise.all(
    memberships.map(async ({ pk, sk }) => {
      try {
        await doc.send(
          new UpdateCommand({
            TableName: tableName(),
            Key: { pk, sk },
            UpdateExpression: 'SET stats = :s',
            ConditionExpression: 'attribute_exists(pk)',
            ExpressionAttributeValues: { ':s': stats },
          }),
        )
      } catch (err) {
        if ((err as { name?: string })?.name !== 'ConditionalCheckFailedException') throw err
      }
    }),
  )
}
