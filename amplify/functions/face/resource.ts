import { defineFunction } from '@aws-amplify/backend'

export const faceFn = defineFunction({
  name: 'face',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 10,
  memoryMB: 512,
})
