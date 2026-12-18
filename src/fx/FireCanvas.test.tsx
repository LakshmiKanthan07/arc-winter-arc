// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { FireCanvas } from './FireCanvas'
import { emptyRun } from './run'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const motion = (reduce: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q.includes('reduce') }))

const ctx = (value: CanvasRenderingContext2D | null) =>
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(value as never)

test('animated canvas when motion is allowed and 2D canvas works', () => {
  motion(false)
  ctx({} as CanvasRenderingContext2D)
  vi.stubGlobal('requestAnimationFrame', () => 1)
  render(<FireCanvas run={emptyRun} flare={false} now={0} />)
  expect(screen.getByTestId('fire-canvas')).toBeTruthy()
})

test('reduced motion gives the static edge glow', () => {
  motion(true)
  ctx({} as CanvasRenderingContext2D)
  render(<FireCanvas run={emptyRun} flare={false} now={0} />)
  expect(screen.getByTestId('fire-static')).toBeTruthy()
  expect(screen.queryByTestId('fire-canvas')).toBeNull()
})

test('no 2D canvas falls back to the static edge glow', () => {
  motion(false)
  ctx(null)
  render(<FireCanvas run={emptyRun} flare={false} now={0} />)
  expect(screen.getByTestId('fire-static')).toBeTruthy()
})
