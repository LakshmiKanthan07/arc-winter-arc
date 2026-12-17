import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  BatchWriteCommand,
  type BatchWriteCommandOutput,
  DynamoDBDocumentClient,
  QueryCommand,
  type QueryCommandInput,
} from '@aws-sdk/lib-dynamodb'

export const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
})

export function tableName(): string {
  const name = process.env.ARC_TABLE
  if (!name) throw new Error('ARC_TABLE is not set')
  return name
}

type Item = Record<string, unknown>

/** Drop storage keys before returning an entity. */
export function strip<T>(item: Item): T {
  const { pk: _pk, sk: _sk, gsi1pk: _g1, gsi1sk: _g2, ttl: _ttl, ...rest } = item
  return rest as T
}

type WriteRequest = NonNullable<BatchWriteCommandOutput['UnprocessedItems']>[string][number]

/** BatchWrite in chunks of 25, retrying unprocessed items with backoff. */
export async function batchWriteAll(requests: WriteRequest[]): Promise<void> {
  const table = tableName()
  for (let i = 0; i < requests.length; i += 25) {
    let pending: WriteRequest[] | undefined = requests.slice(i, i + 25)
    for (let attempt = 0; pending?.length; attempt++) {
      if (attempt === 5) throw new Error('BatchWrite: unprocessed items after retries')
      if (attempt) await new Promise((r) => setTimeout(r, 50 * 2 ** attempt))
      const out: BatchWriteCommandOutput = await doc.send(
        new BatchWriteCommand({ RequestItems: { [table]: pending } }),
      )
      pending = out.UnprocessedItems?.[table]
    }
  }
}

/** True when a TransactWrite was cancelled because the condition on item `index` failed. */
export function isTxConditionFailure(err: unknown, index: number): boolean {
  const e = err as { name?: string; CancellationReasons?: { Code?: string }[] }
  return (
    e?.name === 'TransactionCanceledException' &&
    e.CancellationReasons?.[index]?.Code === 'ConditionalCheckFailed'
  )
}

/** Query every page (partitions here are small and user-scoped). */
export async function queryAll(
  input: Omit<QueryCommandInput, 'TableName' | 'ExclusiveStartKey'>,
): Promise<Item[]> {
  const items: Item[] = []
  let start: Item | undefined
  do {
    const out = await doc.send(
      new QueryCommand({ ...input, TableName: tableName(), ExclusiveStartKey: start }),
    )
    items.push(...((out.Items ?? []) as Item[]))
    start = out.LastEvaluatedKey as Item | undefined
  } while (start)
  return items
}
