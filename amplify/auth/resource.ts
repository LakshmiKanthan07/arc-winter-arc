import { defineAuth } from '@aws-amplify/backend'

// Cognito user pool (email + password). Amplify also creates an identity pool; its roles get no permissions.
export const auth = defineAuth({
  loginWith: { email: true },
})
