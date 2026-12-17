import { DynamoDBDocumentClient, GetCommand, PutCommand, QueryCommand } from '@aws-sdk/lib-dynamodb'
import { mockClient } from 'aws-sdk-client-mock'
import { beforeEach, describe, expect, it } from 'vitest'
import { FaceCheck } from '../../../../shared/types'
import { FACE_CHECK_TTL_SEC, getFaceCheck, listFaceChecks, putFaceCheck } from './index'

const ddb = mockClient(DynamoDBDocumentClient)
process.env.ARC_TABLE = 'ArcTable-test'
beforeEach(() => ddb.reset())

const check: FaceCheck = {
  checkId: '2026-12-17_ls_abc',
  userId: 'u1',
  localDate: '2026-12-17',
  kind: 'liveness_session',
  passed: false,
}

describe('face checks', () => {
  it('put stores pass/fail with a TTL, no image data', async () => {
    ddb.on(PutCommand).resolves({})
    const before = Math.floor(Date.now() / 1000)
    await putFaceCheck(check)
    const item = ddb.commandCalls(PutCommand)[0].args[0].input.Item ?? {}
    expect(item).toMatchObject({ pk: 'USER#u1', sk: 'FACECHECK#2026-12-17_ls_abc' })
    expect(item.ttl).toBeGreaterThanOrEqual(before + FACE_CHECK_TTL_SEC)
    expect(Object.keys(item).sort()).toEqual([...Object.keys(check), 'pk', 'sk', 'ttl'].sort())
  })

  it('get strips keys and ttl, result still matches the strict schema', async () => {
    ddb.on(GetCommand).resolves({
      Item: { ...check, pk: 'USER#u1', sk: 'FACECHECK#2026-12-17_ls_abc', ttl: 1 },
    })
    expect(FaceCheck.parse(await getFaceCheck('u1', check.checkId))).toEqual(check)
    ddb.on(GetCommand).resolves({})
    expect(await getFaceCheck('u2', check.checkId)).toBeUndefined()
  })

  it("list covers only that day's prefix", async () => {
    ddb.on(QueryCommand).resolves({ Items: [] })
    expect(await listFaceChecks('u1', '2026-12-17')).toEqual([])
    expect(ddb.commandCalls(QueryCommand)[0].args[0].input.ExpressionAttributeValues).toEqual({
      ':pk': 'USER#u1',
      ':p': 'FACECHECK#2026-12-17_',
    })
  })
})
