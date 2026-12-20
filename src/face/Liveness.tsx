import { lazy, Suspense, useEffect, useEffectEvent, useState } from 'react'
import { useApi } from '../api/context'
import { amplifyOutputs } from '../config'
import { isDemo } from '../demo'
import { errorText } from '../lib/geo'

const AmplifyLiveness = lazy(() => import('./AmplifyLiveness'))

/** Fixed words: the SDK's own error text (AWS validation messages) is never shown. */
export const FACE_CHECK_FAILED =
  'The face check couldn’t run. Try again, or skip it. Your sets still save.'

type State =
  { s: 'loading' } | { s: 'error'; msg: string } | { s: 'ready'; sessionId: string; region: string }

/**
 * Face liveness capture (F14): Amplify `FaceLivenessDetector` against a session from
 * `POST /face/liveness-session`. Without amplify_outputs.json (mock backend), or in demo mode, it completes
 * straight away. The capture goes to Rekognition only; no image is kept. Skipping is always allowed.
 */
export function Liveness({
  onDone,
  onCancel,
}: {
  onDone: (sessionId: string) => void
  onCancel: () => void
}) {
  const api = useApi()
  const [state, setState] = useState<State>({ s: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const done = useEffectEvent(onDone)

  useEffect(() => {
    let live = true
    api.createLivenessSession().then(
      (sess) => {
        if (!live) return
        // Demo sessions are fake ('mock-liveness'): never send them to Rekognition.
        if (amplifyOutputs && !isDemo()) setState({ s: 'ready', ...sess })
        else done(sess.sessionId)
      },
      (e: unknown) => live && setState({ s: 'error', msg: errorText(e) }),
    )
    return () => {
      live = false
    }
  }, [api, attempt])

  return (
    <div data-testid="liveness" className="flex flex-col gap-3 rounded-xl bg-surface p-4">
      {state.s === 'loading' && <p role="status">Preparing the face check…</p>}
      {state.s === 'ready' && (
        <Suspense fallback={<p role="status">Loading the face check…</p>}>
          {/* The AWS detector ships a light theme, so it keeps a light panel. */}
          <div className="rounded-lg bg-white text-canvas scheme-light">
            <AmplifyLiveness
              sessionId={state.sessionId}
              region={state.region}
              onComplete={() => onDone(state.sessionId)}
              onError={() => setState({ s: 'error', msg: FACE_CHECK_FAILED })}
              onCancel={onCancel}
            />
          </div>
        </Suspense>
      )}
      {state.s === 'error' && (
        <>
          <p role="alert" data-testid="liveness-error">
            {state.msg}
          </p>
          <button
            type="button"
            data-testid="liveness-retry"
            onClick={() => {
              setState({ s: 'loading' })
              setAttempt((n) => n + 1)
            }}
            className="min-h-11 rounded-lg bg-line font-semibold"
          >
            Try again
          </button>
        </>
      )}
      <button
        type="button"
        data-testid="liveness-cancel"
        onClick={onCancel}
        className="min-h-11 font-semibold text-primary"
      >
        Skip the face check
      </button>
    </div>
  )
}
