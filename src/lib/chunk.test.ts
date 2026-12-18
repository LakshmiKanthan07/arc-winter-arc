import { beforeEach, expect, test, vi } from 'vitest'
import { isChunkError, reloadOnceForChunk } from './chunk'

beforeEach(() => sessionStorage.clear())

test('recognises chunk-load errors from Chrome, Safari and Firefox, not other errors', () => {
  expect(isChunkError(new TypeError('Failed to fetch dynamically imported module: /a.js'))).toBe(
    true,
  )
  expect(isChunkError(new TypeError('Importing a module script failed.'))).toBe(true)
  expect(isChunkError(new TypeError('error loading dynamically imported module'))).toBe(true)
  expect(isChunkError(new Error('Network down'))).toBe(false)
})

test('reloads once, then not again within a minute (no reload loop)', () => {
  const reload = vi.fn()
  expect(reloadOnceForChunk(1_000_000, reload)).toBe(true)
  expect(reloadOnceForChunk(1_030_000, reload)).toBe(false)
  expect(reload).toHaveBeenCalledTimes(1)
  expect(reloadOnceForChunk(1_070_000, reload)).toBe(true)
})
