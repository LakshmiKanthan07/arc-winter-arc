// Synthesises the HTTP API with plain CDK (no AWS credentials) and checks what the template says.
import { App, Stack } from 'aws-cdk-lib'
import { Match, Template } from 'aws-cdk-lib/assertions'
import { UserPool } from 'aws-cdk-lib/aws-cognito'
import { Code, Function as LambdaFunction, Runtime } from 'aws-cdk-lib/aws-lambda'
import { describe, expect, it } from 'vitest'
import { allowedOrigins, defineArcApi, ROUTES, THROTTLE, type RouteGroup } from './api'

const synth = () => {
  const stack = new Stack(new App(), 'Test')
  const userPool = new UserPool(stack, 'Pool')
  const userPoolClient = userPool.addClient('Client')
  const fn = (id: string) =>
    new LambdaFunction(stack, id, {
      runtime: Runtime.NODEJS_22_X,
      handler: 'index.handler',
      code: Code.fromInline('x'),
    })
  const groups: RouteGroup[] = ['profile', 'sessions', 'checkins', 'insights', 'groups']
  defineArcApi(stack, {
    userPool,
    userPoolClient,
    allowOrigins: allowedOrigins('https://main.example.amplifyapp.com'),
    functions: Object.fromEntries(groups.map((g) => [g, fn(g)])) as Record<
      RouteGroup,
      LambdaFunction
    >,
  })
  return Template.fromStack(stack)
}

describe('HTTP API (CDK synth)', () => {
  const t = synth()

  it('has every route, each behind the JWT authoriser', () => {
    const routes = t.findResources('AWS::ApiGatewayV2::Route')
    const keys = Object.values(routes)
      .map((r) => r.Properties.RouteKey)
      .sort()
    expect(keys).toEqual(ROUTES.map(([m, p]) => `${m} ${p}`).sort())
    expect(keys.filter((k) => k.includes('face'))).toEqual([])
    for (const r of Object.values(routes)) expect(r.Properties.AuthorizationType).toBe('JWT')
    t.resourceCountIs('AWS::ApiGatewayV2::Authorizer', 1)
    t.hasResourceProperties('AWS::ApiGatewayV2::Authorizer', {
      AuthorizerType: 'JWT',
      IdentitySource: ['$request.header.Authorization'],
    })
  })

  it('one Lambda integration per route group (5)', () => {
    t.resourceCountIs('AWS::ApiGatewayV2::Integration', 5)
  })

  it('CORS allows only localhost + configured origins', () => {
    t.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      CorsConfiguration: Match.objectLike({
        AllowOrigins: [
          'https://localhost:5173',
          'http://localhost:5173',
          'https://main.d14n6ijqbqn35a.amplifyapp.com',
          'https://main.example.amplifyapp.com',
        ],
        AllowHeaders: ['authorization', 'content-type'],
      }),
    })
  })

  it('the $default stage is throttled', () => {
    t.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      StageName: '$default',
      AutoDeploy: true,
      DefaultRouteSettings: {
        ThrottlingRateLimit: THROTTLE.rateLimit,
        ThrottlingBurstLimit: THROTTLE.burstLimit,
      },
    })
  })

  it('allowedOrigins ignores blanks', () => {
    expect(allowedOrigins(' https://a.com, ,https://b.com ')).toEqual([
      'https://localhost:5173',
      'http://localhost:5173',
      'https://main.d14n6ijqbqn35a.amplifyapp.com',
      'https://a.com',
      'https://b.com',
    ])
    expect(allowedOrigins(undefined)).toHaveLength(3)
  })
})
