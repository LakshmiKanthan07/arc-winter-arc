import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { UNAUTHORIZED_EVENT } from '../api/client'
import type { AuthService, User } from './service'

interface AuthState {
  service: AuthService
  user: User | null
  /** False while a previous session is being restored on page load. */
  ready: boolean
  setUser(u: User | null): void
  /** True if the signed-in user already has a profile (GET /profile is not 404). */
  checkOnboarded(): Promise<boolean>
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({
  service,
  initialUser = null,
  checkOnboarded,
  children,
}: {
  service: AuthService
  initialUser?: User | null
  checkOnboarded(): Promise<boolean>
  children: ReactNode
}) {
  const [user, setUser] = useState<User | null>(initialUser)
  const [ready, setReady] = useState(initialUser !== null)

  // Restore a session that survives reloads (Cognito keeps tokens; the mock never does).
  useEffect(() => {
    if (initialUser) return
    let alive = true
    service
      .currentUser()
      .then(async (u) => {
        if (u && alive) setUser({ email: u.email, onboarded: await checkOnboarded() })
      })
      .catch(() => {})
      .finally(() => alive && setReady(true))
    return () => {
      alive = false
    }
  }, [service, initialUser, checkOnboarded])

  // Any 401 from the API means the session is gone: sign in again.
  useEffect(() => {
    const onUnauthorized = () => setUser(null)
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized)
  }, [])

  return (
    <AuthContext
      value={{
        service,
        user,
        ready,
        // A fresh sign-in needn't wait for the page-load session restore to finish.
        setUser: (u) => {
          setUser(u)
          setReady(true)
        },
        checkOnboarded,
      }}
    >
      {children}
    </AuthContext>
  )
}

// oxlint-disable-next-line react/only-export-components -- hook lives next to its provider
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}
