import { Component, Suspense, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { isChunkError, reloadOnceForChunk } from '../lib/chunk'

class ErrorBoundary extends Component<{ children: ReactNode }, { error: unknown }> {
  state = { error: null as unknown }
  static getDerivedStateFromError(error: unknown) {
    return { error }
  }
  componentDidCatch(error: unknown) {
    if (isChunkError(error)) reloadOnceForChunk()
  }
  render() {
    if (this.state.error === null) return this.props.children
    return (
      <div role="alert" data-testid="route-error" className="m-4 rounded-xl bg-surface p-4">
        <h1 className="font-heading text-2xl font-bold">Couldn't load this screen</h1>
        <p className="mt-1 text-sm">Check your connection, then try again.</p>
        <button
          type="button"
          onClick={() => location.reload()}
          className="mt-3 min-h-11 rounded-lg bg-primary px-4 font-semibold text-canvas"
        >
          Retry
        </button>
      </div>
    )
  }
}

const RouteLoading = () => (
  <p role="status" data-testid="route-loading" className="p-6 text-center text-muted">
    Loading…
  </p>
)

/**
 * Wraps the routed screen. Keyed by path: a fresh Suspense boundary shows its fallback even
 * inside the router's transition (so a slow screen shows "Loading…"), and the error resets on
 * navigation.
 */
export function RouteBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <ErrorBoundary key={pathname}>
      <Suspense fallback={<RouteLoading />}>{children}</Suspense>
    </ErrorBoundary>
  )
}
