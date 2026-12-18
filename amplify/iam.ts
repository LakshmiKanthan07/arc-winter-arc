// Per-function DynamoDB actions (QA B4). Each list is what that handler's repository calls send:
// Get/Query for reads; Put/Update/Delete (also inside TransactWrite) for writes.
import type { ITable } from 'aws-cdk-lib/aws-dynamodb'
import { PolicyStatement, type IGrantable } from 'aws-cdk-lib/aws-iam'
import type { RouteGroup } from './api'

const READ = ['dynamodb:GetItem', 'dynamodb:Query']

export const TABLE_ACTIONS: Record<RouteGroup, string[]> = {
  // putProfile, addGoal, stats refresh; DELETE /me: leave groups (tx Delete/Update) + BatchWrite deletes.
  profile: [
    ...READ,
    'dynamodb:PutItem',
    'dynamodb:UpdateItem',
    'dynamodb:DeleteItem',
    'dynamodb:BatchWriteItem',
  ],
  sessions: [...READ, 'dynamodb:PutItem', 'dynamodb:UpdateItem'], // putSession, stats refresh
  checkins: [...READ, 'dynamodb:PutItem', 'dynamodb:UpdateItem'], // putCheckIn (tx Put), stats refresh
  insights: [...READ, 'dynamodb:PutItem', 'dynamodb:UpdateItem'], // suggestions, goals, respond, stats
  face: [...READ, 'dynamodb:PutItem'], // face checks, putProfile
  // create/join (tx Put/Update), leave (tx Delete/Update), stats write-back.
  groups: [...READ, 'dynamodb:PutItem', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem'],
}

/** This table and its indexes only, with only the group's actions. */
export const grantTable = (table: ITable, fn: IGrantable, group: RouteGroup) =>
  fn.grantPrincipal.addToPrincipalPolicy(
    new PolicyStatement({
      actions: TABLE_ACTIONS[group],
      resources: [table.tableArn, `${table.tableArn}/index/*`],
    }),
  )
