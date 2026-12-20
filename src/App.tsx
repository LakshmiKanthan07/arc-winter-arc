import { lazy, Suspense, useCallback, useMemo, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { ApiError, httpClient, mockClient, type ApiClient } from './api/client'
import { ApiContext } from './api/context'
import { AuthProvider, useAuth } from './auth/auth'
import { cognitoAuth } from './auth/cognito'
import { mockAuth, type AuthService, type User } from './auth/service'
import { demoClient } from './api/demo'
import { clearDemo, DEMO_NAME, demoControls, readDemoFlag } from './demo'
import { amplifyOutputs, apiUrl } from './config'
import { Layout } from './components/Layout'
import { AuthScreen } from './screens/AuthScreen'
import { Home } from './screens/Home'
import { LogWorkout } from './screens/LogWorkout'
import { Onboarding } from './screens/Onboarding'
import { Setup } from './screens/Setup'
import { CheckIn } from './screens/CheckIn'
import { Settings } from './screens/Settings'
import { Recap } from './screens/Recap'
import { GroupBoard, Groups } from './screens/Groups'

// Heavy screens (Recharts, MediaPipe) load on demand.
const Progress = lazy(() => import('./screens/Progress').then((m) => ({ default: m.Progress })))
const LiveSet = lazy(() => import('./screens/LiveSet').then((m) => ({ default: m.LiveSet })))

function RequireUser({ onboarded, children }: { onboarded: boolean; children: ReactNode }) {
  const { user, ready } = useAuth()
  if (!ready)
    return (
      <p role="status" data-testid="loading" className="p-6 text-center text-muted">
        Loading…
      </p>
    )
  if (!user) return <Navigate to="/auth" replace />
  if (onboarded && !user.onboarded) return <Navigate to="/onboarding" replace />
  return children
}

export function AppRoutes() {
  return (
    <Suspense
      fallback={
        <p role="status" className="p-6 text-center text-muted">
          Loading…
        </p>
      }
    >
      <Routes>
        <Route path="/auth" element={<AuthScreen />} />
        <Route
          path="/onboarding"
          element={
            <RequireUser onboarded={false}>
              <Onboarding />
            </RequireUser>
          }
        />
        <Route
          element={
            <RequireUser onboarded>
              <Layout />
            </RequireUser>
          }
        >
          <Route index element={<Home />} />
          <Route path="setup" element={<Setup />} />
          <Route path="log" element={<LogWorkout />} />
          <Route path="checkin" element={<CheckIn />} />
          <Route path="progress" element={<Progress />} />
          <Route path="recap" element={<Recap />} />
          <Route path="live" element={<LiveSet />} />
          <Route path="groups" element={<Groups />} />
          <Route path="groups/:id" element={<GroupBoard />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export function Providers({
  api,
  auth,
  user,
  children,
}: {
  api: ApiClient
  auth: AuthService
  user?: User | null
  children: ReactNode
}) {
  const checkOnboarded = useCallback(
    () =>
      api.getProfile().then(
        () => true,
        (e: unknown) => (e instanceof ApiError && e.status === 404 ? false : Promise.reject(e)),
      ),
    [api],
  )
  return (
    <AuthProvider service={auth} initialUser={user} checkOnboarded={checkOnboarded}>
      <ApiContext value={api}>{children}</ApiContext>
    </AuthProvider>
  )
}

export default function App() {
  const demo = useMemo(() => readDemoFlag(), [])
  // Real Cognito + API when amplify_outputs.json (or VITE_API_URL) exists; otherwise mocks.
  // Demo mode always uses the mocks, signed in as the sample user.
  const auth = useMemo(
    () => (amplifyOutputs && !demo ? cognitoAuth(amplifyOutputs) : mockAuth()),
    [demo],
  )
  const api = useMemo(
    () =>
      demo
        ? demoClient({ faceMismatch: () => demoControls.teammate })
        : apiUrl
          ? httpClient(apiUrl, auth.getToken)
          : mockClient(),
    [auth, demo],
  )
  return (
    <Providers
      api={api}
      auth={auth}
      user={demo ? { email: 'arjun@sample.arc', onboarded: true } : undefined}
    >
      {demo ? (
        <p
          data-testid="sample-data-banner"
          data-demo="true"
          className="bg-secondary/15 py-1 text-center text-xs font-semibold"
        >
          Demo mode: sample data ({DEMO_NAME}).{' '}
          <a
            href="/auth?demo=0"
            onClick={clearDemo}
            data-testid="exit-demo"
            className="inline-flex min-h-11 min-w-11 items-center px-3 underline"
          >
            Exit demo
          </a>
        </p>
      ) : (
        !apiUrl && (
          <p
            data-testid="sample-data-banner"
            className="bg-secondary/15 py-1 text-center text-xs font-semibold"
          >
            Sample data: not connected to the ARC backend
          </p>
        )
      )}
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </Providers>
  )
}
