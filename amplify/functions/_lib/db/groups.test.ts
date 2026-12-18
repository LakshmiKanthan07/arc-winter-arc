import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Group, GroupMember } from '../../../../shared/types'
import {
  createGroup,
  getGroupIdByInvite,
  getMember,
  joinGroup,
  listMembers,
  listMyGroups,
  removeGroupMember,
} from './index'

const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'
beforeEach(() => ddb.reset())

const group: Group = {
  groupId: 'g1',
  name: 'Crew',
  inviteCode: 'WNTR26',
  ownerId: 'u1',
  createdAt: '2026-12-17T00:00:00.000Z',
  memberCount: 0,
}
const member = (userId: string): GroupMember => ({
  groupId: 'g1',
  userId,
  displayName: `name-${userId}`,
  joinedAt: '2026-12-17T00:00:00.000Z',
})
const txCancelled = (codes: string[]) =>
  Object.assign(new Error('cancelled'), {
    name: 'TransactionCanceledException',
    CancellationReasons: codes.map((Code) => ({ Code })),
  })
const txItems = (i = 0) =>
  ddb.commandCalls(TransactWriteCommand)[i].args[0].input.TransactItems ?? []

describe('createGroup', () => {
  it('writes invite, group (memberCount 1) and owner membership atomically', async () => {
    ddb.on(TransactWriteCommand).resolves({})
    expect(await createGroup(group, member('u1'))).toBe(true)
    const [invite, meta, owner] = txItems()
    expect(invite.Put).toMatchObject({
      Item: { pk: 'INVITE#WNTR26', sk: 'INVITE', groupId: 'g1' },
      ConditionExpression: 'attribute_not_exists(pk)',
    })
    expect(meta.Put?.Item).toMatchObject({ pk: 'GROUP#g1', sk: 'META', memberCount: 1 })
    expect(owner.Put?.Item).toMatchObject({
      pk: 'GROUP#g1',
      sk: 'MEMBER#u1',
      gsi1pk: 'USER#u1',
      gsi1sk: 'GROUP#g1',
    })
  })

  it('returns false on an invite-code clash', async () => {
    ddb.on(TransactWriteCommand).rejects(txCancelled(['ConditionalCheckFailed', 'None', 'None']))
    expect(await createGroup(group, member('u1'))).toBe(false)
  })
})

describe('joinGroup', () => {
  it('joins with the 20-member cap in the condition', async () => {
    ddb.on(TransactWriteCommand).resolves({})
    expect(await joinGroup(member('u2'))).toBe('joined')
    const [meta, put] = txItems()
    expect(meta.Update).toMatchObject({
      ConditionExpression: 'attribute_exists(pk) AND memberCount < :max',
      ExpressionAttributeValues: { ':one': 1, ':max': 20 },
    })
    expect(put.Put?.ConditionExpression).toBe('attribute_not_exists(pk)')
  })

  it('full group → full', async () => {
    ddb.on(TransactWriteCommand).rejects(txCancelled(['ConditionalCheckFailed', 'None']))
    ddb.on(GetCommand).resolves({ Item: { ...group, memberCount: 20 } })
    expect(await joinGroup(member('u2'))).toBe('full')
  })

  it('missing group throws', async () => {
    ddb.on(TransactWriteCommand).rejects(txCancelled(['ConditionalCheckFailed', 'None']))
    ddb.on(GetCommand).resolves({})
    await expect(joinGroup(member('u2'))).rejects.toThrow('group_not_found')
  })

  it('existing member → already_member and displayName updated', async () => {
    ddb.on(TransactWriteCommand).rejects(txCancelled(['None', 'ConditionalCheckFailed']))
    ddb.on(UpdateCommand).resolves({})
    expect(await joinGroup({ ...member('u2'), displayName: 'New' })).toBe('already_member')
    expect(ddb.commandCalls(UpdateCommand)[0].args[0].input).toMatchObject({
      Key: { pk: 'GROUP#g1', sk: 'MEMBER#u2' },
      ExpressionAttributeValues: { ':d': 'New' },
    })
  })
})

describe('reads', () => {
  it('invite lookup, member check and member list', async () => {
    ddb
      .on(GetCommand, { Key: { pk: 'INVITE#WNTR26', sk: 'INVITE' } })
      .resolves({ Item: { groupId: 'g1' } })
      .on(GetCommand, { Key: { pk: 'GROUP#g1', sk: 'MEMBER#u9' } })
      .resolves({})
    ddb.on(QueryCommand).resolves({
      Items: [{ pk: 'GROUP#g1', sk: 'MEMBER#u1', gsi1pk: 'x', gsi1sk: 'y', ...member('u1') }],
    })
    expect(await getGroupIdByInvite('WNTR26')).toBe('g1')
    expect(await getMember('g1', 'u9')).toBeUndefined()
    expect(await listMembers('g1')).toEqual([member('u1')])
  })

  it('listMyGroups uses the byUser index and skips deleted groups', async () => {
    ddb.on(QueryCommand).resolves({
      Items: [member('u1'), { ...member('u1'), groupId: 'gone' }],
    })
    ddb
      .on(GetCommand, { Key: { pk: 'GROUP#g1', sk: 'META' } })
      .resolves({ Item: { pk: 'GROUP#g1', sk: 'META', ...group } })
      .on(GetCommand, { Key: { pk: 'GROUP#gone', sk: 'META' } })
      .resolves({})
    expect(await listMyGroups('u1')).toEqual([{ group, member: member('u1') }])
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input).toMatchObject({
      IndexName: 'byUser',
      ExpressionAttributeValues: { ':pk': 'USER#u1' },
    })
  })
})

describe('removeGroupMember', () => {
  it('not a member → false, nothing else touched', async () => {
    ddb.on(TransactWriteCommand).rejects(txCancelled(['ConditionalCheckFailed', 'None']))
    expect(await removeGroupMember('g1', 'u9')).toBe(false)
    expect(ddb.commandCalls(GetCommand)).toHaveLength(0)
  })
})
