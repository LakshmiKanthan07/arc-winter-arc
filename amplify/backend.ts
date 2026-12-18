import { defineBackend } from '@aws-amplify/backend'
import { Duration, Stack } from 'aws-cdk-lib'
import { CorsHttpMethod, HttpApi, HttpMethod } from 'aws-cdk-lib/aws-apigatewayv2'
import { HttpUserPoolAuthorizer } from 'aws-cdk-lib/aws-apigatewayv2-authorizers'
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import { PolicyStatement } from 'aws-cdk-lib/aws-iam'
import type { IFunction } from 'aws-cdk-lib/aws-lambda'
import { CfnCollection } from 'aws-cdk-lib/aws-rekognition'
import { auth } from './auth/resource'
import { defineArcTable } from './data/tables'
import { checkinsFn } from './functions/checkins/resource'
import { faceFn } from './functions/face/resource'
import { groupsFn } from './functions/groups/resource'
import { insightsFn } from './functions/insights/resource'
import { profileFn } from './functions/profile/resource'
import { sessionsFn } from './functions/sessions/resource'

const backend = defineBackend({
  auth,
  profileFn,
  sessionsFn,
  checkinsFn,
  insightsFn,
  faceFn,
  groupsFn,
})

// ---------- HTTP API + Cognito JWT authoriser ----------

const apiStack = backend.createStack('api')

const authorizer = new HttpUserPoolAuthorizer(
  'ArcUserPoolAuthorizer',
  backend.auth.resources.userPool,
  { userPoolClients: [backend.auth.resources.userPoolClient] },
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

const integration = (id: string, fn: { resources: { lambda: IFunction } }) =>
  new HttpLambdaIntegration(id, fn.resources.lambda)
const profile = integration('ProfileIntegration', backend.profileFn)
const sessions = integration('SessionsIntegration', backend.sessionsFn)
const checkins = integration('CheckinsIntegration', backend.checkinsFn)
const insights = integration('InsightsIntegration', backend.insightsFn)
const face = integration('FaceIntegration', backend.faceFn)
const groups = integration('GroupsIntegration', backend.groupsFn)

const routes: [HttpMethod, string, HttpLambdaIntegration][] = [
  [HttpMethod.GET, '/profile', profile],
  [HttpMethod.PUT, '/profile', profile],
  [HttpMethod.PUT, '/goals', profile],
  [HttpMethod.PUT, '/gym', profile],
  [HttpMethod.DELETE, '/me', profile],
  [HttpMethod.POST, '/sessions', sessions],
  [HttpMethod.GET, '/sessions', sessions],
  [HttpMethod.POST, '/checkins', checkins],
  [HttpMethod.GET, '/insights', insights],
  [HttpMethod.POST, '/suggestions/{id}/response', insights],
  [HttpMethod.POST, '/face/liveness-session', face],
  [HttpMethod.POST, '/face/enroll', face],
  [HttpMethod.POST, '/face/verify', face],
  [HttpMethod.DELETE, '/face', face],
  [HttpMethod.POST, '/groups', groups],
  [HttpMethod.GET, '/groups', groups],
  [HttpMethod.POST, '/groups/join', groups],
  [HttpMethod.GET, '/groups/{id}/leaderboard', groups],
  [HttpMethod.DELETE, '/groups/{id}/me', groups],
]
for (const [method, path, target] of routes) {
  api.addRoutes({ path, methods: [method], integration: target, authorizer })
}

// ---------- DynamoDB (single table, owned by data-dynamo) ----------

const { table } = defineArcTable(backend.createStack('data'))
// Least privilege: each function gets only this table.
for (const fn of [
  backend.profileFn,
  backend.sessionsFn,
  backend.checkinsFn,
  backend.insightsFn,
  backend.faceFn,
  backend.groupsFn,
]) {
  fn.addEnvironment('ARC_TABLE', table.tableName)
  table.grantReadWriteData(fn.resources.lambda)
}

// ---------- Rekognition (face vectors only; no images stored) ----------

const faceStack = backend.createStack('face')
const collection = new CfnCollection(faceStack, 'ArcFaceCollection', {
  collectionId: `arc-faces-${faceStack.stackName}`,
})
const collectionArn = collection.attrArn

backend.faceFn.addEnvironment('ARC_FACE_COLLECTION', collection.ref)
backend.faceFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    // Liveness session APIs have no resource-level permissions.
    actions: ['rekognition:CreateFaceLivenessSession', 'rekognition:GetFaceLivenessSessionResults'],
    resources: ['*'],
  }),
)
backend.faceFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({
    actions: [
      'rekognition:IndexFaces',
      'rekognition:SearchFacesByImage',
      'rekognition:DeleteFaces',
    ],
    resources: [collectionArn],
  }),
)
// profile: consent withdrawal and DELETE /me remove the face.
backend.profileFn.addEnvironment('ARC_FACE_COLLECTION', collection.ref)
backend.profileFn.resources.lambda.addToRolePolicy(
  new PolicyStatement({ actions: ['rekognition:DeleteFaces'], resources: [collectionArn] }),
)
// The FaceLivenessDetector streams video with short-lived identity-pool credentials: this one action only.
backend.auth.resources.authenticatedUserIamRole.addToPrincipalPolicy(
  new PolicyStatement({ actions: ['rekognition:StartFaceLivenessSession'], resources: ['*'] }),
)

backend.addOutput({
  custom: {
    API: {
      arcApi: { endpoint: api.url, region: Stack.of(api).region, apiName: 'arcApi' },
    },
  },
})
