import { useCallback, useEffect, useState, type ReactNode } from 'react'

type State<T> = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ok'; data: T }

/** Loads data once and renders loading / error (with retry) / empty / content. */
export function useAsync<T>(load: () => Promise<T>) {
  const [state, setState] = useState<State<T>>({ kind: 'loading' })
  const run = useCallback(() => {
    setState({ kind: 'loading' })
    load().then(
      (data) => setState({ kind: 'ok', data }),
      (e: unknown) =>
        setState({
          kind: 'error',
          message: e instanceof Error ? e.message : 'Something went wrong',
        }),
    )
  }, [load])
  useEffect(run, [run])
  return { state, retry: run }
}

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
  const { state, retry } = useAsync(load)
  if (state.kind === 'loading')
    return (
      <p role="status" data-testid="loading" className="p-6 text-center text-navy/60">
        Loading…
      </p>
    )
  if (state.kind === 'error')
    return (
      <div role="alert" data-testid="load-error" className="m-4 rounded-xl bg-white p-4">
        <p>Couldn’t load this: {state.message}</p>
        <button type="button" onClick={retry} className="mt-2 font-semibold text-action">
          Try again
        </button>
      </div>
    )
  if (isEmpty?.(state.data)) return <div data-testid="empty">{empty}</div>
  return <>{children(state.data)}</>
}
