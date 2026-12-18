import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  TransactWriteCommand,
} from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import * as db from '../../../amplify/functions/_lib/db'
import { event, profile } from '../../../amplify/functions/_lib/testing'
import { makeProfileHandler } from '../../../amplify/functions/profile/profile'

// §13 "DELETE /me removes the face from the collection and the user from every group".
// Runs the real profile handler on the real DynamoDB repository (SDK mocked), because the
// in-memory test repo does not model group memberships on delete.
const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'
const NOW = new Date('2026-12-18T06:00:00Z')

beforeEach(() => {
  ddb.reset()
  ddb
    .on(GetCommand, { Key: { pk: 'USER#u1', sk: 'PROFILE' } })
    .resolves({ Item: { pk: 'USER#u1', sk: 'PROFILE', ...profile('u1', { faceId: 'face-u1' }) } })
    .on(GetCommand, { Key: { pk: 'GROUP#g1', sk: 'META' } })
    .resolves({ Item: { pk: 'GROUP#g1', sk: 'META', groupId: 'g1', memberCount: 3 } })
    .on(GetCommand, { Key: { pk: 'GROUP#g2', sk: 'META' } })
    .resolves({ Item: { pk: 'GROUP#g2', sk: 'META', groupId: 'g2', memberCount: 1 } })
  ddb
    .on(QueryCommand, { IndexName: 'byUser' })
    .resolves({ Items: [{ groupId: 'g1' }, { groupId: 'g2' }] })
    .on(QueryCommand, { KeyConditionExpression: 'pk = :pk' })
    .resolves({
      Items: [
        { pk: 'USER#u1', sk: 'PROFILE' },
        { pk: 'USER#u1', sk: 'SESSION#2026-12-17' },
        { pk: 'USER#u1', sk: 'CHECKIN#2026-12-17' },
      ],
    })
  ddb.on(TransactWriteCommand).resolves({})
  ddb.on(BatchWriteCommand).resolves({})
})

describe('DELETE /me (real repository, mocked DynamoDB)', () => {
  it('deletes the face, leaves every group and deletes only the caller’s partition', async () => {
    const deletedFaces: string[] = []
    const handler = makeProfileHandler(db, () => NOW, {
      deleteFace: async (id) => void deletedFaces.push(id),
    })

    const res = await handler(event('DELETE /me', { sub: 'u1' }))

    expect(res.statusCode).toBe(204)
    expect(deletedFaces).toEqual(['face-u1'])

    const tx = ddb.commandCalls(TransactWriteCommand).map((c) => c.args[0].input.TransactItems)
    expect(tx.map((items) => items?.[0]?.Delete?.Key)).toEqual([
      { pk: 'GROUP#g1', sk: 'MEMBER#u1' },
      { pk: 'GROUP#g2', sk: 'MEMBER#u1' },
    ])
    // Each leave also decrements that group's memberCount.
    for (const items of tx)
      expect(items?.[1]?.Update?.UpdateExpression).toMatch(/memberCount - :one/)

    const deletedKeys = ddb
      .commandCalls(BatchWriteCommand)
      .flatMap((c) => c.args[0].input.RequestItems?.['ArcTable-test'] ?? [])
      .map((r) => r.DeleteRequest?.Key)
    expect(deletedKeys).toHaveLength(3)
    expect(new Set(deletedKeys.map((k) => k?.pk))).toEqual(new Set(['USER#u1']))
  })

  it('no token → 401 and nothing is deleted', async () => {
    const handler = makeProfileHandler(db, () => NOW, { deleteFace: async () => {} })
    expect((await handler(event('DELETE /me'))).statusCode).toBe(401)
    expect(ddb.commandCalls(TransactWriteCommand)).toHaveLength(0)
    expect(ddb.commandCalls(BatchWriteCommand)).toHaveLength(0)
  })
})
