import { App, Stack } from 'aws-cdk-lib'
import { Template } from 'aws-cdk-lib/assertions'
import { describe, expect, it } from 'vitest'
import { defineArcTable } from './tables'

describe('defineArcTable', () => {
  it('creates one on-demand table with pk/sk and the byUser GSI', () => {
    const stack = new Stack(new App(), 'Test')
    const { table } = defineArcTable(stack)
    expect(table).toBeDefined()
    const t = Template.fromStack(stack)
    t.resourceCountIs('AWS::DynamoDB::Table', 1)
    t.hasResource('AWS::DynamoDB::Table', { DeletionPolicy: 'Retain' })
    t.hasResourceProperties('AWS::DynamoDB::Table', {
      BillingMode: 'PAY_PER_REQUEST',
      KeySchema: [
        { AttributeName: 'pk', KeyType: 'HASH' },
        { AttributeName: 'sk', KeyType: 'RANGE' },
      ],
      PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
      TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true },
      GlobalSecondaryIndexes: [
        {
          IndexName: 'byUser',
          KeySchema: [
            { AttributeName: 'gsi1pk', KeyType: 'HASH' },
            { AttributeName: 'gsi1sk', KeyType: 'RANGE' },
          ],
        },
      ],
    })
  })
})
