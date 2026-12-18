// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import App from './App'
import { isDemo, readDemoFlag } from './demo'

afterEach(() => {
  cleanup()
  sessionStorage.clear()
  history.replaceState(null, '', '/')
})

test('?demo=1 sticks for the tab; ?demo=0 clears it', () => {
  expect(readDemoFlag('?demo=1')).toBe(true)
  expect(readDemoFlag('')).toBe(true)
  expect(readDemoFlag('?demo=0')).toBe(false)
  expect(isDemo()).toBe(false)
})

test('?demo=1 opens Home signed in as the sample user, with the demo banner', async () => {
  history.replaceState(null, '', '/?demo=1')
  render(<App />)
  expect(await screen.findByTestId('home-screen', {}, { timeout: 5000 })).toBeTruthy()
  const banner = screen.getByTestId('sample-data-banner')
  expect(banner.dataset.demo).toBe('true')
  expect(banner.textContent).toMatch(/Sample: Arjun/)
})
