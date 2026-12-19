import { defineFunction } from '@aws-amplify/backend'

export const checkinsFn = defineFunction({
  name: 'checkins',
  entry: './handler.ts',
  runtime: 22,
  timeoutSeconds: 10,
  memoryMB: 1024,
})
