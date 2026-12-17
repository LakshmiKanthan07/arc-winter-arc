// ARC DynamoDB table (see docs/data-model.md). Called from amplify/backend.ts:
//   const { table } = defineArcTable(backend.createStack('data'))
import { RemovalPolicy, type Stack } from 'aws-cdk-lib'
import { AttributeType, BillingMode, Table } from 'aws-cdk-lib/aws-dynamodb'

import { ARC_GSI_BY_USER } from '../functions/_lib/db/keys'

export { ARC_GSI_BY_USER }

export function defineArcTable(stack: Stack): { table: Table } {
  const table = new Table(stack, 'ArcTable', {
    partitionKey: { name: 'pk', type: AttributeType.STRING },
    sortKey: { name: 'sk', type: AttributeType.STRING },
    billingMode: BillingMode.PAY_PER_REQUEST,
    pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
    // RETAIN so deleting a stack never drops user data; empty sandbox tables cost nothing on-demand.
    removalPolicy: RemovalPolicy.RETAIN,
    // Items with a `ttl` (epoch seconds) expire automatically: short-lived FaceCheck records.
    timeToLiveAttribute: 'ttl',
  })
  // Sparse: only GroupMember items carry gsi1pk/gsi1sk ("my groups", deleteAllForUser).
  table.addGlobalSecondaryIndex({
    indexName: ARC_GSI_BY_USER,
    partitionKey: { name: 'gsi1pk', type: AttributeType.STRING },
    sortKey: { name: 'gsi1sk', type: AttributeType.STRING },
  })
  return { table }
}
