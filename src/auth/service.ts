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
