// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { PasswordInput } from './PasswordInput'

afterEach(cleanup)

test('the eye toggle switches the field between hidden and shown, with matching aria', () => {
  render(<PasswordInput label="Password" testId="pw" />)
  const field = screen.getByLabelText('Password') as HTMLInputElement
  const toggle = screen.getByRole('button', { name: 'Show password' })
  expect(field.type).toBe('password')
  expect(toggle.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(toggle)
  expect(field.type).toBe('text')
  expect(toggle.getAttribute('aria-label')).toBe('Hide password')
  expect(toggle.getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(toggle)
  expect(field.type).toBe('password')
  expect(toggle.getAttribute('aria-label')).toBe('Show password')
})

test('pressing the toggle with a mouse keeps focus and the typed value in the field', () => {
  render(<PasswordInput label="Password" testId="pw" />)
  const field = screen.getByTestId('pw') as HTMLInputElement
  field.focus()
  fireEvent.change(field, { target: { value: 'Winter-arc1' } })
  const toggle = screen.getByTestId('pw-toggle')
  // mousedown is prevented, so the browser doesn't move focus to the button.
  expect(fireEvent.mouseDown(toggle)).toBe(false)
  fireEvent.click(toggle)
  expect(document.activeElement).toBe(field)
  expect(field.value).toBe('Winter-arc1')
})
