import { createContext, useContext, useState, type ReactNode } from 'react'

import type { AuthService, User } from './service'

interface AuthState {
  service: AuthService
  user: User | null
  setUser(u: User | null): void
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({
  service,
  initialUser = null,
  children,
}: {
  service: AuthService
  initialUser?: User | null
  children: ReactNode
}) {
  const [user, setUser] = useState<User | null>(initialUser)
  return <AuthContext value={{ service, user, setUser }}>{children}</AuthContext>
}

// oxlint-disable-next-line react/only-export-components -- hook lives next to its provider
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}
