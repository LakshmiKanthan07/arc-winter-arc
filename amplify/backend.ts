import { defineBackend } from '@aws-amplify/backend'
import { Duration, Stack } from 'aws-cdk-lib'
import { CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2'
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers'
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import { auth } from './auth/resource'
import { defineArcTable } from './data/tables'
import { profileFn } from './functions/profile/resource'
import { sessionsFn } from './functions/sessions/resource'
import { checkinsFn } from './functions/checkins/resource'
import { insightsFn } from './functions/insights/resource'

const backend = defineBackend({ auth, profileFn, sessionsFn, checkinsFn, insightsFn })

// ---------- HTTP API + Cognito JWT authoriser ----------

const apiStack = backend.createStack('api')

const authorizer = new HttpUserPoolAuthorizer(
  'ArcUserPoolAuthorizer',
  backend.auth.resources.userPool,
  {
    userPoolClients: [backend.auth.resources.userPoolClient],
  },
)

// CORS: localhost (dev) + the Amplify Hosting domain(s), comma-separated in ARC_ALLOWED_ORIGINS at deploy time.
const allowOrigins = [
  'https://localhost:5173',
  'http://localhost:5173',
  ...(process.env.ARC_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
]

const api = new HttpApi(apiStack, 'ArcHttpApi', {
  apiName: 'arcApi',
  createDefaultStage: true,
  corsPreflight: {
    allowOrigins,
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

const profileIntegration = new HttpLambdaIntegration(
  'ProfileIntegration',
  backend.profileFn.resources.lambda,
)
const sessionsIntegration = new HttpLambdaIntegration(
  'SessionsIntegration',
  backend.sessionsFn.resources.lambda,
)

const checkinsIntegration = new HttpLambdaIntegration(
  'CheckinsIntegration',
  backend.checkinsFn.resources.lambda,
)

const insightsIntegration = new HttpLambdaIntegration(
  'InsightsIntegration',
  backend.insightsFn.resources.lambda,
)

const routes: [HttpMethod, string, HttpLambdaIntegration][] = [
  [HttpMethod.GET, '/profile', profileIntegration],
  [HttpMethod.PUT, '/profile', profileIntegration],
  [HttpMethod.PUT, '/goals', profileIntegration],
  [HttpMethod.PUT, '/gym', profileIntegration],
  [HttpMethod.POST, '/checkins', checkinsIntegration],
  [HttpMethod.GET, '/insights', insightsIntegration],
  [HttpMethod.POST, '/suggestions/{id}/response', insightsIntegration],
  [HttpMethod.POST, '/sessions', sessionsIntegration],
  [HttpMethod.GET, '/sessions', sessionsIntegration],
]
for (const [method, path, integration] of routes) {
  api.addRoutes({ path, methods: [method], integration, authorizer })
}

// ---------- DynamoDB (single table, owned by data-dynamo) ----------

const { table } = defineArcTable(backend.createStack('data'))
// Least privilege: each function gets only this table, nothing else.
for (const fn of [backend.profileFn, backend.sessionsFn, backend.checkinsFn, backend.insightsFn]) {
  fn.addEnvironment('ARC_TABLE', table.tableName)
  table.grantReadWriteData(fn.resources.lambda)
}

backend.addOutput({
  custom: {
    API: {
      arcApi: { endpoint: api.url, region: Stack.of(api).region, apiName: 'arcApi' },
    },
  },
})
