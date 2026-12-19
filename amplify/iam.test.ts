// Proves each function's DynamoDB grant covers every repository call its handler makes (and no more
// than TABLE_ACTIONS says): a missing action would only fail in AWS.
import { readFileSync } from 'node:fs'
import { App, Stack } from 'aws-cdk-lib'
import { Template } from 'aws-cdk-lib/assertions'
import { AttributeType, Table } from 'aws-cdk-lib/aws-dynamodb'
import { Code, Function as LambdaFunction, Runtime } from 'aws-cdk-lib/aws-lambda'
import { describe, expect, it } from 'vitest'
import * as db from './functions/_lib/db'
import type { RouteGroup } from './api'
import { grantTable, TABLE_ACTIONS } from './iam'

const G = 'dynamodb:GetItem'
const Q = 'dynamodb:Query'
const P = 'dynamodb:PutItem'
const U = 'dynamodb:UpdateItem'
const D = 'dynamodb:DeleteItem'
const B = 'dynamodb:BatchWriteItem'

/** What each repository function sends (read from amplify/functions/_lib/db). */
const REPO_ACTIONS: Record<string, string[]> = {
  getProfile: [G],
  putProfile: [P],
  addGoal: [P],
  getActiveGoal: [Q],
  listGoals: [Q],
  deleteAllForUser: [Q, G, D, U, B],
  getSession: [G],
  putSession: [P],
  listSessions: [Q],
  putCheckIn: [P],
  getCheckIn: [G],
  listCheckIns: [Q],
  putFaceCheck: [P],
  getFaceCheck: [G],
  listFaceChecks: [Q],
  putWeight: [P],
  listWeights: [Q],
  deleteWeight: [D],
  getPendingGoal: [Q],
  putPendingGoal: [Q, P, D],
  deletePendingGoal: [Q, B],
  putSuggestion: [P],
  getSuggestion: [G],
  getLatestSuggestion: [Q],
  respondToSuggestion: [U],
  createGroup: [P],
  getGroupIdByInvite: [G],
  getGroup: [G],
  getMember: [G],
  listMembers: [Q],
  joinGroup: [G, P, U],
  listMyGroups: [Q, G],
  removeGroupMember: [G, D, U],
  updateMemberStats: [Q, U],
}

const GROUPS = Object.keys(TABLE_ACTIONS) as RouteGroup[]
const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const repoCalls = (group: RouteGroup) => {
  let code = source(`./functions/${group}/${group}.ts`)
  if (code.includes("from '../_lib/summary'")) code += source('./functions/_lib/summary.ts')
  return [...new Set([...code.matchAll(/repo\.(\w+)\(/g)].map((m) => m[1]!))]
}

describe('per-function DynamoDB grants', () => {
  it('every repository function the db module exports is mapped', () => {
    const fns = Object.entries(db)
      .filter(
        ([k, v]) =>
          typeof v === 'function' &&
          /^(get|put|add|list|delete|create|join|remove|update|respond)/.test(k),
      )
      .map(([k]) => k)
    expect(fns.filter((f) => !(f in REPO_ACTIONS))).toEqual([])
  })

  it.each(GROUPS)('%s: the grant covers every call its handler makes', (group) => {
    const calls = repoCalls(group)
    expect(calls.length).toBeGreaterThan(0)
    const needed = new Set(calls.flatMap((c) => REPO_ACTIONS[c] ?? [`unmapped:${c}`]))
    expect([...needed].filter((a) => !TABLE_ACTIONS[group].includes(a))).toEqual([])
  })

  it('no function gets Scan, and only profile can BatchWrite', () => {
    for (const g of GROUPS) {
      expect(TABLE_ACTIONS[g]).not.toContain('dynamodb:Scan')
      expect(TABLE_ACTIONS[g].includes(B)).toBe(g === 'profile')
    }
  })

  it('the synthesised policy is scoped to the table and its indexes', () => {
    const stack = new Stack(new App(), 'T')
    const table = new Table(stack, 'Arc', {
      partitionKey: { name: 'pk', type: AttributeType.STRING },
    })
    const fn = new LambdaFunction(stack, 'Fn', {
      runtime: Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: Code.fromInline('x'),
    })
    grantTable(table, fn, 'face')
    const [policy] = Object.values(Template.fromStack(stack).findResources('AWS::IAM::Policy'))
    const [stmt] = policy!.Properties.PolicyDocument.Statement
    expect(stmt.Action.sort()).toEqual([...TABLE_ACTIONS.face].sort())
    expect(JSON.stringify(stmt.Resource)).toMatch(/\/index\/\*/)
    expect(stmt.Resource).toHaveLength(2)
  })
})
