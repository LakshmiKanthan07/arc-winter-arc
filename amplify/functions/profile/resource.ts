import { defineFunction } from '@aws-amplify/backend'

export const profileFn = defineFunction({
  name: 'profile',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 10,
  memoryMB: 1024,
})
