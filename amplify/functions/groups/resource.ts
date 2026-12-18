import { defineFunction } from '@aws-amplify/backend'

export const groupsFn = defineFunction({
  name: 'groups',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 10,
  memoryMB: 256,
})
