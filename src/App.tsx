import { useMemo, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { httpClient, mockClient, type ApiClient } from './api/client'
import { ApiContext } from './api/context'
import { AuthProvider, useAuth } from './auth/auth'
import { mockAuth, type AuthService, type User } from './auth/service'
import { Layout } from './components/Layout'
import { AuthScreen } from './screens/AuthScreen'
import { Home } from './screens/Home'
import { LogWorkout } from './screens/LogWorkout'
import { Onboarding } from './screens/Onboarding'
import { Setup } from './screens/Setup'
import { CheckIn } from './screens/CheckIn'
import { Settings } from './screens/Settings'
import { GroupBoard, Groups } from './screens/Groups'
import { Progress } from './screens/Progress'

function RequireUser({ onboarded, children }: { onboarded: boolean; children: ReactNode }) {
  const { user } = useAuth()
  if (!user) return <Navigate to="/auth" replace />
  if (onboarded && !user.onboarded) return <Navigate to="/onboarding" replace />
  return children
}

export function AppRoutes() {
  return (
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
        <Route path="groups" element={<Groups />} />
        <Route path="groups/:id" element={<GroupBoard />} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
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
  return (
    <AuthProvider service={auth} initialUser={user}>
      <ApiContext value={api}>{children}</ApiContext>
    </AuthProvider>
  )
}

export default function App() {
  // VITE_API_URL unset → mock adapter (no backend deployed yet).
  const url = import.meta.env.VITE_API_URL as string | undefined
  const auth = useMemo(() => mockAuth(), [])
  const api = useMemo(() => (url ? httpClient(url, auth.getToken) : mockClient()), [url, auth])
  return (
    <Providers api={api} auth={auth}>
      {!url && (
        <p
          data-testid="sample-data-banner"
          className="bg-fire/15 py-1 text-center text-xs font-semibold"
        >
          Sample data: not connected to the ARC backend
        </p>
      )}
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </Providers>
  )
}
