// Synthesises the REAL Amplify backend (amplify/backend.ts) with no AWS credentials and checks the
// CloudFormation it would deploy. Catches CDK/Amplify errors before the first `ampx sandbox`.
// Not covered here: anything only AWS can tell (quotas, IAM at runtime).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Match, Template } from 'aws-cdk-lib/assertions'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ROUTES, THROTTLE } from './api'
import { TABLE_ACTIONS } from './iam'

let out: string
let rootOutputs = ''
/** Every synthesised template as text. */
let everything = ''
const templates: Record<string, Template> = {}
const raw: Record<string, { Resources: Record<string, { Type: string; Properties: any }> }> = {} // eslint-disable-line @typescript-eslint/no-explicit-any -- CloudFormation JSON

/** Nested stack templates by role: api, auth, data, function. */
const stack = (role: string) => {
  const t = templates[role]
  if (!t) throw new Error(`no ${role} stack in ${Object.keys(templates).join(', ')}`)
  return t
}
const ofType = (role: string, type: string) =>
  Object.entries(raw[role]!.Resources).filter(([, r]) => r.Type === type)

beforeAll(() => {
  out = mkdtempSync(join(tmpdir(), 'arc-synth-'))
  execFileSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'amplify/backend.ts'], {
    env: {
      ...process.env,
      CDK_OUTDIR: out,
      CDK_CONTEXT_JSON: JSON.stringify({
        'amplify-backend-namespace': 'arc',
        'amplify-backend-name': 'synthtest',
        'amplify-backend-type': 'sandbox',
      }),
      AWS_REGION: 'us-east-1',
      ARC_ALLOWED_ORIGINS: 'https://main.example.amplifyapp.com',
    },
    stdio: 'pipe',
  })
  const root = readdirSync(out).find((n) => /^amplify-.*\.template\.json$/.test(n))!
  rootOutputs = JSON.stringify(JSON.parse(readFileSync(join(out, root), 'utf8')).Outputs)
  everything = readdirSync(out)
    .filter((n) => n.endsWith('.template.json'))
    .map((n) => readFileSync(join(out, n), 'utf8'))
    .join('\n')
  for (const f of readdirSync(out).filter((n) => n.endsWith('.nested.template.json'))) {
    const role = ['api', 'auth', 'data', 'function'].find((r) => f.includes(r))
    if (!role) continue
    raw[role] = JSON.parse(readFileSync(join(out, f), 'utf8'))
    templates[role] = Template.fromJSON(raw[role]!)
  }
}, 240_000)

afterAll(() => out && rmSync(out, { recursive: true, force: true }))

describe('amplify/backend.ts synth (no AWS credentials)', () => {
  it('produces the four nested stacks', () => {
    expect(Object.keys(templates).sort()).toEqual(['api', 'auth', 'data', 'function'])
  })

  it('HTTP API: every route behind the JWT authoriser, throttled, CORS limited', () => {
    const api = stack('api')
    const routes = ofType('api', 'AWS::ApiGatewayV2::Route').map(([, r]) => r.Properties)
    expect(routes.map((r) => r.RouteKey).sort()).toEqual(ROUTES.map(([m, p]) => `${m} ${p}`).sort())
    for (const r of routes) expect(r.AuthorizationType).toBe('JWT')
    api.resourceCountIs('AWS::ApiGatewayV2::Authorizer', 1)
    api.hasResourceProperties('AWS::ApiGatewayV2::Authorizer', { AuthorizerType: 'JWT' })
    api.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      DefaultRouteSettings: {
        ThrottlingRateLimit: THROTTLE.rateLimit,
        ThrottlingBurstLimit: THROTTLE.burstLimit,
      },
    })
    api.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      CorsConfiguration: Match.objectLike({
        AllowOrigins: Match.arrayWith(['https://main.example.amplifyapp.com']),
      }),
    })
    const origins = JSON.stringify(
      ofType('api', 'AWS::ApiGatewayV2::Api')[0]![1].Properties.CorsConfiguration.AllowOrigins,
    )
    expect(origins).not.toContain('*')
  })

  it('five Lambdas on Node 22 with the right env vars', () => {
    const fns = ofType('function', 'AWS::Lambda::Function').map(([id, r]) => ({
      id,
      runtime: r.Properties.Runtime,
      env: Object.keys(r.Properties.Environment?.Variables ?? {}),
    }))
    expect(fns).toHaveLength(5)
    for (const f of fns) {
      expect(f.runtime).toBe('nodejs22.x')
      expect(f.env).toContain('ARC_TABLE')
    }
  })

  it('memory: 1024 MB on the hot path, 512 MB for groups (cold start is CPU-bound)', () => {
    const memory = Object.fromEntries(
      ofType('function', 'AWS::Lambda::Function').map(([id, r]) => [
        id.match(/^(\w+?)lambda/i)![1]!.toLowerCase(),
        r.Properties.MemorySize,
      ]),
    )
    expect(memory).toEqual({
      profile: 1024,
      sessions: 1024,
      insights: 1024,
      checkins: 1024,
      groups: 512,
    })
  })

  it('each function gets exactly its DynamoDB actions and nothing else', () => {
    const policies = ofType('function', 'AWS::IAM::Policy')
    expect(policies).toHaveLength(5)
    for (const [group, actions] of Object.entries(TABLE_ACTIONS)) {
      const [, p] = policies.find(([id]) => id.startsWith(`${group}lambda`))!
      const stmts: { Action: string | string[]; Resource: unknown }[] =
        p.Properties.PolicyDocument.Statement
      expect(stmts.flatMap((s) => [s.Action].flat()).sort()).toEqual([...actions].sort())
      expect(actions).not.toContain('dynamodb:Scan')
      for (const s of stmts) expect(s.Resource).not.toBe('*')
    }
  })

  it('nothing from Rekognition remains, and the signed-in identity role has no permissions', () => {
    expect(everything).not.toMatch(/rekognition|liveness|ARC_FACE_COLLECTION|arcFaceCollection/i)
    expect(ofType('auth', 'AWS::IAM::Policy')).toEqual([])
  })

  it('DynamoDB table: pk/sk, byUser GSI, TTL', () => {
    const data = stack('data')
    data.resourceCountIs('AWS::DynamoDB::Table', 1)
    data.hasResourceProperties('AWS::DynamoDB::Table', {
      KeySchema: Match.arrayWith([Match.objectLike({ AttributeName: 'pk', KeyType: 'HASH' })]),
      GlobalSecondaryIndexes: Match.arrayWith([Match.objectLike({ IndexName: 'byUser' })]),
      TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true },
    })
    // Amplify forces Delete in sandbox mode (tables.ts asks for Retain, which applies to branch deploys).
    data.hasResource('AWS::DynamoDB::Table', { DeletionPolicy: 'Delete' })
  })

  it('amplify_outputs.json gets the API endpoint and table name', () => {
    for (const k of ['arcApi', 'endpoint', 'arcTable']) expect(rootOutputs).toContain(`\\"${k}\\"`)
  })

  it('Cognito: email sign-in user pool and an identity pool', () => {
    const auth = stack('auth')
    auth.hasResourceProperties('AWS::Cognito::UserPool', {
      UsernameAttributes: ['email'],
    })
    auth.resourceCountIs('AWS::Cognito::IdentityPool', 1)
  })

  it('Cognito: password policy matches the sign-up form; no user enumeration (SEC-003/006)', () => {
    const auth = stack('auth')
    auth.resourceCountIs('AWS::Cognito::UserPool', 1)
    auth.hasResourceProperties('AWS::Cognito::UserPool', {
      Policies: {
        PasswordPolicy: {
          MinimumLength: 8,
          RequireUppercase: true,
          RequireLowercase: true,
          RequireNumbers: true,
          RequireSymbols: true,
        },
      },
    })
    const clients = ofType('auth', 'AWS::Cognito::UserPoolClient')
    expect(clients.length).toBeGreaterThan(0)
    for (const [, c] of clients) expect(c.Properties.PreventUserExistenceErrors).toBe('ENABLED')
  })
})
