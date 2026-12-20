import { useEffect, useState, type ReactNode } from 'react'

type State<T> = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ok'; data: T }

/** Loads data and renders loading / error (with retry) / empty / content. */
export function AsyncView<T>({
  load,
  isEmpty,
  empty,
  children,
}: {
  load: () => Promise<T>
  isEmpty?: (data: T) => boolean
  empty?: ReactNode
  children: (data: T) => ReactNode
}) {
  const [state, setState] = useState<State<T>>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    load().then(
      (data) => alive && setState({ kind: 'ok', data }),
      (e: unknown) =>
        alive &&
        setState({
          kind: 'error',
          message: e instanceof Error ? e.message : 'Something went wrong',
        }),
    )
    return () => {
      alive = false
    }
  }, [load, attempt])

  const retry = () => {
    setState({ kind: 'loading' })
    setAttempt((n) => n + 1)
  }

  if (state.kind === 'loading')
    return (
      <p role="status" data-testid="loading" className="p-6 text-center text-muted">
        Loading…
      </p>
    )
  if (state.kind === 'error')
    return (
      <div role="alert" data-testid="load-error" className="m-4 rounded-xl bg-surface p-4">
        <p>Couldn’t load this: {state.message}</p>
        <button type="button" onClick={retry} className="mt-2 font-semibold text-primary">
          Try again
        </button>
      </div>
    )
  if (isEmpty?.(state.data)) return <div data-testid="empty">{empty}</div>
  return <>{children(state.data)}</>
}
