// FaceCheck repository (docs/data-model.md A26–A28). Pass/fail only; items expire via TTL.
import { GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb'
import type { FaceCheck } from '../../../../shared/types'
import { doc, queryAll, strip, tableName } from './client'
import { keys, userPk } from './keys'

export const FACE_CHECK_TTL_SEC = 2 * 24 * 60 * 60

export async function putFaceCheck(c: FaceCheck): Promise<void> {
  await doc.send(
    new PutCommand({
      TableName: tableName(),
      Item: {
        ...c,
        ...keys.faceCheck(c.userId, c.checkId),
        ttl: Math.floor(Date.now() / 1000) + FACE_CHECK_TTL_SEC,
      },
    }),
  )
}

/** Keyed in the caller's partition, so another user's checkId is never found. */
export async function getFaceCheck(
  userId: string,
  checkId: string,
): Promise<FaceCheck | undefined> {
  const out = await doc.send(
    new GetCommand({ TableName: tableName(), Key: keys.faceCheck(userId, checkId) }),
  )
  return out.Item ? strip<FaceCheck>(out.Item) : undefined
}

/** That local day's checks only (checkId starts with the date). */
export async function listFaceChecks(userId: string, localDate: string): Promise<FaceCheck[]> {
  const items = await queryAll({
    KeyConditionExpression: 'pk = :pk AND begins_with(sk, :p)',
    ExpressionAttributeValues: { ':pk': userPk(userId), ':p': `FACECHECK#${localDate}_` },
  })
  return items.map((i) => strip<FaceCheck>(i))
}
