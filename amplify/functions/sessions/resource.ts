import { defineFunction } from '@aws-amplify/backend'

export const sessionsFn = defineFunction({
  name: 'sessions',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 10,
  memoryMB: 1024,
})
