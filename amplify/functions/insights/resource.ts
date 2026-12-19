import { defineFunction } from '@aws-amplify/backend'

export const insightsFn = defineFunction({
  name: 'insights',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 10,
  memoryMB: 1024,
})
