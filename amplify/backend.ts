import { defineBackend } from '@aws-amplify/backend'
import { Stack } from 'aws-cdk-lib'
import { PolicyStatement } from 'aws-cdk-lib/aws-iam'
import { CfnCollection } from 'aws-cdk-lib/aws-rekognition'
import { allowedOrigins, defineArcApi } from './api'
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

// ---------- HTTP API + Cognito JWT authoriser (amplify/api.ts) ----------

const apiStack = backend.createStack('api')
const { api, stage } = defineArcApi(apiStack, {
  userPool: backend.auth.resources.userPool,
  userPoolClient: backend.auth.resources.userPoolClient,
  allowOrigins: allowedOrigins(process.env.ARC_ALLOWED_ORIGINS),
  functions: {
    profile: backend.profileFn.resources.lambda,
    sessions: backend.sessionsFn.resources.lambda,
    checkins: backend.checkinsFn.resources.lambda,
    insights: backend.insightsFn.resources.lambda,
    face: backend.faceFn.resources.lambda,
    groups: backend.groupsFn.resources.lambda,
  },
})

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
      arcApi: { endpoint: stage.url, region: Stack.of(api).region, apiName: 'arcApi' },
    },
  },
})
