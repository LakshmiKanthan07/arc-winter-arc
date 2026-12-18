// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { renderAt } from '../test-utils'

afterEach(cleanup)

test('empty state, bad code is rejected client-side, valid code joins and shows the board', async () => {
  renderAt('/groups')
  expect(await screen.findByTestId('empty')).toBeTruthy()
  fireEvent.change(screen.getByTestId('join-code'), { target: { value: 'AB0' } })
  fireEvent.change(screen.getByTestId('join-name'), { target: { value: 'Aria' } })
  fireEvent.click(screen.getByTestId('join-submit'))
  expect((await screen.findByTestId('group-error')).textContent).toMatch(/6 letters/)
  fireEvent.change(screen.getByTestId('join-code'), { target: { value: 'wntr26' } })
  fireEvent.click(screen.getByTestId('join-submit'))
  const rows = await screen.findAllByTestId('leaderboard-row')
  expect(rows).toHaveLength(4)
  expect(rows[0]!.textContent).toMatch(/Kabir/)
})

test('leaderboard tabs re-rank and show only public fields', async () => {
  renderAt('/groups')
  await screen.findByTestId('empty')
  fireEvent.change(screen.getByTestId('join-code'), { target: { value: 'WNTR26' } })
  fireEvent.change(screen.getByTestId('join-name'), { target: { value: 'Aria' } })
  fireEvent.click(screen.getByTestId('join-submit'))
  await screen.findAllByTestId('leaderboard-row')
  fireEvent.click(screen.getByTestId('board-tab-consistency'))
  await waitFor(() =>
    expect(screen.getAllByTestId('leaderboard-row')[0]!.textContent).toMatch(/93%/),
  )
  const text = screen.getByTestId('leaderboard').textContent ?? ''
  expect(text).not.toMatch(/risk|sleep|motivation/i)
  fireEvent.click(screen.getByTestId('leave-group'))
  expect(await screen.findByTestId('empty')).toBeTruthy()
})

test('join and create inputs have visible labels', async () => {
  renderAt('/groups')
  await screen.findByTestId('empty')
  expect(screen.getByLabelText('Invite code')).toBe(screen.getByTestId('join-code'))
  expect(screen.getByLabelText('Group name')).toBe(screen.getByTestId('create-name'))
  expect(screen.getAllByLabelText('Your name in this group')).toHaveLength(2)
})

test('an invite link pre-fills the code; the board copies a link with the group code', async () => {
  renderAt('/groups?join=wntr26')
  expect(screen.getByTestId('join-invited')).toBeTruthy()
  expect((screen.getByTestId('join-code') as HTMLInputElement).value).toBe('WNTR26')
  fireEvent.change(screen.getByTestId('join-name'), { target: { value: 'Aria' } })
  fireEvent.click(screen.getByTestId('join-submit'))
  const writeText = vi.fn(() => Promise.resolve())
  Object.assign(navigator, { clipboard: { writeText } })
  fireEvent.click(await screen.findByTestId('copy-invite'))
  expect(await screen.findByTestId('copy-invite-message')).toBeTruthy()
  expect(writeText).toHaveBeenCalledWith(`${location.origin}/groups?join=WNTR26`)
})
