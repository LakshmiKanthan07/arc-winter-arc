// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ApiContext } from '../api/context'
import { mockClient } from '../api/client'
import { FACE_CHECK_FAILED, Liveness } from './Liveness'

// A real backend is configured, and the SDK fails with AWS validation text.
vi.mock('../config', () => ({ amplifyOutputs: { auth: {} }, apiUrl: '' }))
vi.mock('./AmplifyLiveness', () => ({
  default: ({ onError }: { onError: () => void }) => {
    queueMicrotask(onError)
    return <p>detector</p>
  },
}))

afterEach(cleanup)
beforeEach(() => sessionStorage.clear())

const show = async (onDone = vi.fn()) => {
  const api = mockClient({ delayMs: 0 })
  await api.putProfile({ ...(await api.getProfile()), faceConsent: true })
  render(
    <ApiContext value={api}>
      <Liveness onDone={onDone} onCancel={vi.fn()} />
    </ApiContext>,
  )
  return onDone
}

test('demo mode never uses the real detector: it completes straight away', async () => {
  sessionStorage.setItem('arc:demo', '1')
  const onDone = await show()
  await vi.waitFor(() => expect(onDone).toHaveBeenCalledOnce())
  expect(screen.queryByText('detector')).toBeNull()
})

test('a detector error shows fixed words, never the SDK message', async () => {
  await show()
  expect((await screen.findByTestId('liveness-error')).textContent).toBe(FACE_CHECK_FAILED)
})
