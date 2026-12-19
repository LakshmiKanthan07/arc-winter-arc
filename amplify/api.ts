// HTTP API (payload v2) with a Cognito JWT authoriser on every route. Plain CDK so it can be
// synthesised in a unit test without AWS credentials (see api.test.ts).
import { Duration, type Stack } from 'aws-cdk-lib'
import { CorsHttpMethod, HttpApi, HttpMethod, type HttpStage } from 'aws-cdk-lib/aws-apigatewayv2'
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers'
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import type { IUserPool, IUserPoolClient } from 'aws-cdk-lib/aws-cognito'
import type { IFunction } from 'aws-cdk-lib/aws-lambda'

export type RouteGroup = 'profile' | 'sessions' | 'checkins' | 'insights' | 'face' | 'groups'

/** Every spec §11 route (+ GET /profile, GET /groups) → the Lambda that owns its route group. */
export const ROUTES: [HttpMethod, string, RouteGroup][] = [
  [HttpMethod.GET, '/profile', 'profile'],
  [HttpMethod.PUT, '/profile', 'profile'],
  [HttpMethod.PUT, '/goals', 'profile'],
  [HttpMethod.DELETE, '/goals/pending', 'profile'],
  [HttpMethod.PUT, '/gym', 'profile'],
  [HttpMethod.DELETE, '/me', 'profile'],
  [HttpMethod.GET, '/weights', 'profile'],
  [HttpMethod.PUT, '/weights/{date}', 'profile'],
  [HttpMethod.DELETE, '/weights/{date}', 'profile'],
  [HttpMethod.POST, '/sessions', 'sessions'],
  [HttpMethod.GET, '/sessions', 'sessions'],
  [HttpMethod.POST, '/checkins', 'checkins'],
  [HttpMethod.GET, '/insights', 'insights'],
  [HttpMethod.GET, '/recap', 'insights'],
  [HttpMethod.POST, '/suggestions/{id}/response', 'insights'],
  [HttpMethod.POST, '/face/liveness-session', 'face'],
  [HttpMethod.POST, '/face/enroll', 'face'],
  [HttpMethod.POST, '/face/verify', 'face'],
  [HttpMethod.DELETE, '/face', 'face'],
  [HttpMethod.POST, '/groups', 'groups'],
  [HttpMethod.GET, '/groups', 'groups'],
  [HttpMethod.POST, '/groups/join', 'groups'],
  [HttpMethod.GET, '/groups/{id}/leaderboard', 'groups'],
  [HttpMethod.DELETE, '/groups/{id}/me', 'groups'],
]

/** Steady-state requests/second and burst for the whole API (HTTP APIs have no per-user usage plans). */
export const THROTTLE = { rateLimit: 20, burstLimit: 40 }

/** localhost (dev) + the Amplify Hosting domain(s), comma-separated in ARC_ALLOWED_ORIGINS. */
export const allowedOrigins = (env: string | undefined): string[] => [
  'https://localhost:5173',
  'http://localhost:5173',
  // Amplify Hosting app d14n6ijqbqn35a (manual deploy against the dev sandbox backend).
  'https://main.d14n6ijqbqn35a.amplifyapp.com',
  ...(env ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
]

export const defineArcApi = (
  stack: Stack,
  props: {
    userPool: IUserPool
    userPoolClient: IUserPoolClient
    functions: Record<RouteGroup, IFunction>
    allowOrigins: string[]
  },
): { api: HttpApi; stage: HttpStage } => {
  const api = new HttpApi(stack, 'ArcHttpApi', {
    apiName: 'arcApi',
    createDefaultStage: false,
    corsPreflight: {
      allowOrigins: props.allowOrigins,
      allowMethods: [
        CorsHttpMethod.GET,
        CorsHttpMethod.POST,
        CorsHttpMethod.PUT,
        CorsHttpMethod.DELETE,
      ],
      allowHeaders: ['authorization', 'content-type'],
      maxAge: Duration.hours(1),
    },
  })
  const stage = api.addStage('DefaultStage', {
    stageName: '$default',
    autoDeploy: true,
    throttle: THROTTLE,
  })

  const authorizer = new HttpUserPoolAuthorizer('ArcUserPoolAuthorizer', props.userPool, {
    userPoolClients: [props.userPoolClient],
  })
  const integrations = new Map<RouteGroup, HttpLambdaIntegration>()
  const integrationFor = (g: RouteGroup) => {
    let i = integrations.get(g)
    if (!i)
      integrations.set(g, (i = new HttpLambdaIntegration(`${g}Integration`, props.functions[g])))
    return i
  }
  for (const [method, path, group] of ROUTES)
    api.addRoutes({ path, methods: [method], integration: integrationFor(group), authorizer })

  return { api, stage }
}
