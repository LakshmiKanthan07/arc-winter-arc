import { defineAuth } from '@aws-amplify/backend'

// Cognito user pool (email + password) and identity pool. The identity pool's
// authenticated role later gets rekognition:StartFaceLivenessSession only (Day 4).
export const auth = defineAuth({
  loginWith: { email: true },
})
