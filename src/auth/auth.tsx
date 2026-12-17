import { createContext, useContext, useState, type ReactNode } from 'react'

export interface User {
  email: string
  onboarded: boolean
}

/** Cognito (Amplify Auth) implements this once backend-api lands; the UI only sees this interface. */
export interface AuthService {
  signUp(email: string, password: string): Promise<User>
  signIn(email: string, password: string): Promise<User>
  signOut(): Promise<void>
  getToken(): Promise<string | null>
}

/** Mock: accepts any well-formed input, holds the session in memory only (no credentials stored). */
export function mockAuth(): AuthService {
  return {
    signUp: async (email) => ({ email, onboarded: false }),
    signIn: async (email) => ({ email, onboarded: true }),
    signOut: async () => {},
    getToken: async () => 'mock-token',
  }
}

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
