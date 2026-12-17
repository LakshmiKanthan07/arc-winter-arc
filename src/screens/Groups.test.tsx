// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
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
